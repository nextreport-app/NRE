/** Disposable localhost database; storage is an in-memory private-object fixture. */
import { randomUUID } from "node:crypto";
import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
const store = vi.hoisted(() => ({
  files: new Map<string, Uint8Array>(),
  paths: new Set<string>(),
  fail: false,
  saves: vi.fn(),
}));
vi.mock("../../storage", () => ({
  readReportFile: async (path: string) => {
    if (store.fail || !store.files.has(path))
      throw Error("private-storage-unavailable");
    return Buffer.from(store.files.get(path)!);
  },
  saveReportFile: async (id: string, bytes: Buffer) => {
    const path = `private/${id}/${crypto.randomUUID()}.pptx`;
    store.files.set(path, Buffer.from(bytes));
    store.paths.add(path);
    store.saves(path);
    return path;
  },
}));
import { completeReportGeneration } from "../../report-generation-events";
import { prisma } from "../../prisma";
import { reportApprovalDigest } from "../../report-schedules/approval";
import {
  preserveReviewedReport,
  activeArchiveByToken,
  ownedArchive,
  purgeExpiredArchives,
  ensureArchiveRow,
  prepareArchiveFile,
} from "../service";
import { purgeExpiredReportsForUser } from "../../report-retention";
const url = process.env.REPORTING_DESK_TEST_DATABASE_URL,
  owner = `archive_${randomUUID()}`,
  clientId = `client_${randomUUID()}`,
  reportId = `report_${randomUUID()}`;
let created = false,
  digest = "";
const summary = JSON.stringify({
  version: 1,
  campaigns: [],
  cover: { dateRange: "December 1–7" },
});
describe.skipIf(!url)("preserved report lifecycle on PostgreSQL", () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (
      !["localhost", "127.0.0.1"].includes(parsed.hostname) ||
      process.env.DATABASE_URL !== url
    )
      throw Error("Select a disposable localhost database explicitly.");
    await prisma.user.create({
      data: {
        id: owner,
        email: `${owner}@example.test`,
        planId: "professional",
        paidThrough: new Date(Date.now() + 86400000),
        reportRetentionDays: 30,
      },
    });
    created = true;
  });
  beforeEach(async () => {
    store.files.clear();
    store.saves.mockClear();
    store.fail = false;
    store.files.set(
      "private/original.pptx",
      Buffer.from("reviewed-version-one"),
    );
    await prisma.client.deleteMany({ where: { userId: owner } });
    await prisma.client.create({
      data: {
        id: clientId,
        userId: owner,
        accountName: "Original client",
        currency: "USD",
        timezone: "America/New_York",
      },
    });
    const r = await prisma.report.create({
      data: {
        id: reportId,
        clientId,
        status: "COMPLETE",
        shareToken: randomUUID(),
        fileName: "Reviewed.pptx",
        filePath: "private/original.pptx",
        summaryJson: summary,
        displayName: "December weekly",
        createdAt: new Date(Date.now() - 45 * 86400000),
      },
    });
    digest = reportApprovalDigest(r);
  });
  afterAll(async () => {
    if (created) {
      const rows = await prisma.reportArchive.findMany({
        where: { client: { userId: owner } },
        select: { filePath: true },
      });
      await prisma.blobDeletion.deleteMany({
        where: {
          url: {
            in: [
              "private/original.pptx",
              ...rows.flatMap((r) => (r.filePath ? [r.filePath] : [])),
              ...store.paths,
              "private/edited.pptx",
            ],
          },
        },
      });
      await prisma.user.delete({ where: { id: owner } });
    }
    await prisma.$disconnect();
  });
  it("freezes metrics, file bytes, client identity and period independently of edits and original report expiry", async () => {
    const saved = await preserveReviewedReport(reportId, owner, digest),
      a = (await ownedArchive(saved.id, owner))!;
    expect(a.summaryJson).toBe(summary);
    expect(a.filePath).not.toBe("private/original.pptx");
    expect(Buffer.from(store.files.get(a.filePath!)!).toString()).toBe(
      "reviewed-version-one",
    );
    await prisma.report.update({
      where: { id: reportId },
      data: {
        summaryJson: JSON.stringify({
          version: 1,
          campaigns: [],
          cover: { dateRange: "Changed" },
        }),
        filePath: "private/edited.pptx",
      },
    });
    await prisma.client.update({
      where: { id: clientId },
      data: {
        accountName: "Renamed",
        currency: "INR",
        timezone: "Asia/Kolkata",
      },
    });
    expect(await purgeExpiredReportsForUser(owner)).toBe(1);
    const preserved = await activeArchiveByToken(a.publicToken);
    expect(preserved).toMatchObject({
      clientName: "Original client",
      currency: "USD",
      timezone: "America/New_York",
      periodLabel: "December 1–7",
      summaryJson: summary,
      reportId: null,
    });
    expect(Buffer.from(store.files.get(preserved!.filePath!)!).toString()).toBe(
      "reviewed-version-one",
    );
  });
  it("deduplicates repeated preserves and enforces content immutability in PostgreSQL", async () => {
    const a = await preserveReviewedReport(reportId, owner, digest),
      b = await preserveReviewedReport(reportId, owner, digest);
    expect(a.id).toBe(b.id);
    expect(a.expiresAt).toBe(b.expiresAt);
    expect(store.saves).toHaveBeenCalledTimes(1);
    await expect(
      prisma.reportArchive.update({
        where: { id: a.id },
        data: { summaryJson: "changed" },
      }),
    ).rejects.toThrow("immutable");
    await expect(
      prisma.reportArchive.update({
        where: { id: a.id },
        data: { filePath: "private/replacement.pptx" },
      }),
    ).rejects.toThrow("immutable");
  });
  it("keeps unprepared/failed copies private and can retry after storage recovers", async () => {
    const a = await prisma.$transaction((tx) =>
      ensureArchiveRow(tx, reportId, owner, digest),
    );
    expect(await activeArchiveByToken(a.publicToken)).toBeNull();
    store.fail = true;
    await expect(prepareArchiveFile(a.id)).rejects.toThrow(
      "could not be preserved",
    );
    expect(await activeArchiveByToken(a.publicToken)).toBeNull();
    store.fail = false;
    await preserveReviewedReport(reportId, owner, digest);
    expect(await activeArchiveByToken(a.publicToken)).not.toBeNull();
  });
  it("enforces ownership and explicit expiry/revocation while retaining owner access to a revoked copy", async () => {
    await expect(
      preserveReviewedReport(reportId, "foreign", digest),
    ).rejects.toMatchObject({ status: 404 });
    const saved = await preserveReviewedReport(reportId, owner, digest),
      a = (await ownedArchive(saved.id, owner))!;
    expect(await ownedArchive(a.id, "foreign")).toBeNull();
    await prisma.reportArchive.update({
      where: { id: a.id },
      data: { revokedAt: new Date() },
    });
    expect(await activeArchiveByToken(a.publicToken)).toBeNull();
    expect(await ownedArchive(a.id, owner)).not.toBeNull();
    await prisma.reportArchive.update({
      where: { id: a.id },
      data: { revokedAt: null },
    });
    expect(await activeArchiveByToken(a.publicToken)).not.toBeNull();
    const future = new Date(Date.now() + 31 * 86400000);
    expect(await activeArchiveByToken(a.publicToken, future)).toBeNull();
    expect(await purgeExpiredArchives(future, owner)).toBeGreaterThanOrEqual(1);
    expect(
      await prisma.reportArchive.findUnique({ where: { id: a.id } }),
    ).toBeNull();
    expect(
      await prisma.blobDeletion.findUnique({ where: { url: a.filePath! } }),
    ).not.toBeNull();
    await prisma.blobDeletion.deleteMany({ where: { url: a.filePath! } });
  });
  it("never publishes an unapproved scheduled draft or silently preserves a changed digest", async () => {
    await expect(
      preserveReviewedReport(reportId, owner, "0".repeat(64)),
    ).rejects.toMatchObject({ status: 409 });
    await prisma.report.update({
      where: { id: reportId },
      data: { requiresApproval: true },
    });
    await expect(
      preserveReviewedReport(reportId, owner, digest),
    ).rejects.toMatchObject({ status: 409 });
    expect(await prisma.reportArchive.count({ where: { clientId } })).toBe(0);
  });
  it("keeps a finalized report unchanged when a late generation result arrives, and queues only the unused new file", async () => {
    const before = await prisma.report.findUniqueOrThrow({
        where: { id: reportId },
      }),
      unused = `private/unused-${owner}.pptx`;
    await completeReportGeneration({
      where: { id: reportId },
      data: { filePath: unused, summaryJson: "stale worker content" },
    });
    const after = await prisma.report.findUniqueOrThrow({
      where: { id: reportId },
    });
    expect(after.filePath).toBe(before.filePath);
    expect(after.summaryJson).toBe(before.summaryJson);
    expect(
      await prisma.blobDeletion.findUnique({ where: { url: unused } }),
    ).not.toBeNull();
    await prisma.blobDeletion.deleteMany({ where: { url: unused } });
  });
});
