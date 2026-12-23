/** The guard uses the existing durable UsageBucket table; only an explicitly selected local DB is allowed. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../prisma";
import { reserveDriveExport, releaseDriveExport, DRIVE_EXPORT_GUARD_MS, type DriveExportLease } from "../drive-export-guard";
const url = process.env.LAUNCH_TEST_DATABASE_URL;
const leases: DriveExportLease[] = [];
const source = () => ({ userId: `local-drive-${randomUUID()}`, reportId: "report", folderId: "folder", filePath: "private-source-v1", fileName: "report.pptx" });
describe.skipIf(!url)("Drive export reservation with real PostgreSQL", () => {
  beforeAll(() => { if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname) || process.env.DATABASE_URL !== url) throw Error("Explicit disposable local database required."); });
  afterAll(async () => { await prisma.usageBucket.deleteMany({ where: { key: { in: leases.map(lease => lease.key) } } }); await prisma.$disconnect(); });
  it("permits only one of twenty simultaneous exports of the same file and destination", async () => {
    const input = source();
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => reserveDriveExport(input)));
    const accepted = results.filter(result => result.status === "fulfilled");
    expect(accepted).toHaveLength(1);
    for (const result of accepted) if (result.status === "fulfilled") leases.push(result.value);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(19);
    await expect(reserveDriveExport(input)).rejects.toMatchObject({ status: 409 });
  });
  it("separates owners, destinations and file revisions and canonicalizes object key order", async () => {
    const input = source();
    for (const next of [input, { ...input, userId: input.userId + "other" }, { ...input, folderId: "another-folder" }, { ...input, filePath: "private-source-v2" }]) leases.push(await reserveDriveExport(next));
    await expect(reserveDriveExport({ fileName: input.fileName, filePath: input.filePath, folderId: input.folderId, reportId: input.reportId, userId: input.userId })).rejects.toMatchObject({ status: 409 });
  });
  it("allows immediate safe retries and prevents a late cleanup from removing a newer reservation", async () => {
    const input = source(), now = new Date();
    const first = await reserveDriveExport(input, now); leases.push(first);
    await releaseDriveExport(first);
    const second = await reserveDriveExport(input, new Date(now.getTime() + 1000)); leases.push(second);
    await releaseDriveExport(first);
    await expect(reserveDriveExport(input, new Date(now.getTime() + 2000))).rejects.toMatchObject({ status: 409 });
    const later = await reserveDriveExport(input, new Date(now.getTime() + DRIVE_EXPORT_GUARD_MS + 1001)); leases.push(later);
    await releaseDriveExport(second);
    await expect(reserveDriveExport(input, new Date(now.getTime() + DRIVE_EXPORT_GUARD_MS + 1002))).rejects.toMatchObject({ status: 409 });
  });
});
