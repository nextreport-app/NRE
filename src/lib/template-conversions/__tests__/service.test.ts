import { beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
const m = vi.hoisted(() => ({
  receipt: vi.fn(),
  user: vi.fn(),
  client: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  find: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  asset: vi.fn(),
  tx: vi.fn(),
  lock: vi.fn(),
  put: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  queue: vi.fn(),
  deleteMany: vi.fn(),
}));
vi.mock("../notifications",()=>({queueTemplateSubmission:m.receipt}));
vi.mock("../../prisma", () => ({
  prisma: {
    $transaction: m.tx,
    $queryRaw: m.lock,
    user: { findUniqueOrThrow: m.user },
    client: { findFirst: m.client },
    templateConversionRequest: {
      count: m.count,
      create: m.create,
      findUnique: m.find,
      update: m.update,
      updateMany: m.updateMany,
      deleteMany: m.deleteMany,
    },
    agencyTemplate: { updateMany: m.asset },
  },
}));
vi.mock("@vercel/blob", () => ({ put: m.put }));
vi.mock("../../subscription", () => ({
  getSubscriptionStatus: () => ({ isBlocked: false }),
  isAdminEmail: (email: string) => email === "staff@example.test",
}));
vi.mock("../../agency-templates/upload", () => ({
  uploadAgencyTemplate: m.upload,
}));
vi.mock("../../agency-templates/service", () => ({
  removeAgencyTemplate: m.remove,
}));
vi.mock("../../blob-deletion-outbox", () => ({ queueBlobDeletions: m.queue }));
import { prisma } from "../../prisma";
import { CONVERSION_CHECKS } from "../policy";
import {
  validateConversionSource,
  submitTemplateConversion,
  stageConvertedTemplate,
  publishConvertedTemplate,
} from "../service";
const version = "2026-11-30T00:00:00.000Z";
const request = {
  id: "req",
  userId: "owner",
  mappedTemplateId: "asset",
  status: "READY_FOR_REVIEW",
  updatedAt: new Date(version),
};
async function source() {
  const zip = new JSZip();
  zip.file("ppt/presentation.xml", "<p:presentation/>");
  zip.file("ppt/slides/slide1.xml", "<p:sld/>");
  return zip.generateAsync({ type: "nodebuffer" });
}
beforeEach(() => {
  vi.clearAllMocks();
  m.tx.mockImplementation((fn: (tx: typeof prisma) => unknown) => fn(prisma));
  m.user.mockResolvedValue({ email: "owner@example.test", emailVerified: new Date() });
  m.client.mockResolvedValue({ id: "client" });
  m.count.mockResolvedValue(0);
  m.put.mockResolvedValue({ url: "https://private.test/source" });
  m.find.mockResolvedValue(request);
  m.upload.mockResolvedValue("new-asset");
  m.updateMany.mockResolvedValue({ count: 1 });
  m.asset.mockResolvedValue({ count: 1 });
});
describe("managed template conversion", () => {
  it("accepts an arbitrary original layout without treating it as a mapped output", async () => {
    await expect(
      validateConversionSource(await source()),
    ).resolves.toBeUndefined();
  });
  it("rejects non-PowerPoint files and active embedded payloads", async () => {
    await expect(
      validateConversionSource(Buffer.from("invalid")),
    ).rejects.toThrow();
    const zip = await JSZip.loadAsync(await source());
    zip.file("ppt/embeddings/oleObject1.bin", "payload");
    await expect(
      validateConversionSource(await zip.generateAsync({ type: "nodebuffer" })),
    ).rejects.toThrow("macros or embedded");
  });
  it("requires ownership of the selected client before storing a source", async () => {
    m.client.mockResolvedValue(null);
    await expect(
      submitTemplateConversion("owner", {
        name: "Deck",
        clientId: "foreign",
        requirements: "",
        fileName: "deck.pptx",
        bytes: await source(),
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(m.put).not.toHaveBeenCalled();
  });
  it("stores the source privately as a request, never as a selectable template", async () => {
    await submitTemplateConversion("owner", {
      name: "Deck",
      clientId: "client",
      requirements: "Keep brand",
      fileName: "deck.pptx",
      bytes: await source(),
    });
    expect(m.put.mock.calls[0][2].access).toBe("private");
    expect(m.create.mock.calls[0][0].data).toMatchObject({
      userId: "owner",
      status: "UPLOADING",
      clientId: "client",
    });
    expect(m.update.mock.calls[0][0].data.status).toBe("SUBMITTED");
    expect(m.receipt).toHaveBeenCalledWith(prisma,expect.objectContaining({userId:"owner",email:"owner@example.test",name:"Deck",clientId:"client"}));
    expect(m.upload).not.toHaveBeenCalled();
  });
  it("denies non-staff conversion and publication", async () => {
    await expect(
      stageConvertedTemplate("req", "owner@example.test", {
        name: "Deck",
        variant: "DARK",
        bytes: Buffer.from("x"),
        expectedVersion: version,
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(m.upload).not.toHaveBeenCalled();
  });
  it("stages only a validated staff-review asset, separate from approval", async () => {
    await stageConvertedTemplate("req", "staff@example.test", {
      name: "Deck",
      variant: "DARK",
      bytes: Buffer.from("mapped"),
      expectedVersion: version,
    });
    expect(m.upload).toHaveBeenCalledWith(
      "owner",
      "Deck",
      "DARK",
      expect.any(Buffer),
      { staffReview: true },
    );
    expect(m.updateMany.mock.calls[0][0].data).toMatchObject({
      mappedTemplateId: "new-asset",
      status: "READY_FOR_REVIEW",
    });
    expect(m.asset).not.toHaveBeenCalled();
  });
  it("cleans a newly staged asset when the request changes during conversion", async () => {
    m.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      stageConvertedTemplate("req", "staff@example.test", {
        name: "Deck",
        variant: "DARK",
        bytes: Buffer.from("mapped"),
        expectedVersion: version,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(m.remove).toHaveBeenCalledWith("new-asset", "owner");
  });
  it("requires every check, evidence and the latest request before publication", async () => {
    await expect(
      publishConvertedTemplate("req", "staff@example.test", {
        expectedVersion: version,
        checks: {},
        reviewNotes: "Reviewed all samples and data",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(m.asset).not.toHaveBeenCalled();
  });
  it("publishes only the matching owner's staged asset and records the reviewer/checks", async () => {
    const checks = Object.fromEntries(
      CONVERSION_CHECKS.map((key) => [key, true]),
    );
    await publishConvertedTemplate("req", "staff@example.test", {
      expectedVersion: version,
      checks,
      reviewNotes:
        "Weekly/monthly/daily reports and long campaign names verified.",
    });
    expect(m.asset.mock.calls[0][0]).toMatchObject({
      where: {
        id: "asset",
        userId: "owner",
        status: "STAFF_REVIEW",
        archivedAt: null,
      },
      data: { status: "READY", approvedAt: expect.any(Date) },
    });
    expect(m.updateMany.mock.calls[0][0].data).toMatchObject({
      status: "APPROVED",
      approvedBy: "staff@example.test",
    });
    expect(
      JSON.parse(m.updateMany.mock.calls[0][0].data.reviewNotes).checks,
    ).toEqual(checks);
  });
  it("rejects stale approval and missing/deleted staged files", async () => {
    const checks = Object.fromEntries(
      CONVERSION_CHECKS.map((key) => [key, true]),
    );
    await expect(
      publishConvertedTemplate("req", "staff@example.test", {
        expectedVersion: "old",
        checks,
        reviewNotes: "All sample output reviewed",
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(m.asset).not.toHaveBeenCalled();
    m.asset.mockResolvedValue({ count: 0 });
    await expect(
      publishConvertedTemplate("req", "staff@example.test", {
        expectedVersion: version,
        checks,
        reviewNotes: "All sample output reviewed",
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(m.updateMany).not.toHaveBeenCalled();
  });
});

it("accepts ordinary embedded chart workbooks but rejects nested macro content", async () => {
  const book = new JSZip();
  book.file("xl/workbook.xml", "<workbook/>");
  const deck = await JSZip.loadAsync(await source());
  deck.file(
    "ppt/embeddings/chart-data.xlsx",
    await book.generateAsync({ type: "nodebuffer" }),
  );
  await expect(
    validateConversionSource(await deck.generateAsync({ type: "nodebuffer" })),
  ).resolves.toBeUndefined();
  book.file("xl/vbaProject.bin", "active");
  deck.file(
    "ppt/embeddings/chart-data.xlsx",
    await book.generateAsync({ type: "nodebuffer" }),
  );
  await expect(
    validateConversionSource(await deck.generateAsync({ type: "nodebuffer" })),
  ).rejects.toThrow("active content");
});

it("reserves different requests for different owned clients without selecting a design", async () => {
  for (const clientId of ["client-a", "client-b"])
    await submitTemplateConversion("owner", {
      name: clientId,
      clientId,
      requirements: "",
      fileName: "deck.pptx",
      bytes: await source(),
    });
  expect(m.client.mock.calls.map((call) => call[0].where)).toEqual([
    { id: "client-a", userId: "owner" },
    { id: "client-b", userId: "owner" },
  ]);
  expect(m.create.mock.calls.map((call) => call[0].data.clientId)).toEqual([
    "client-a",
    "client-b",
  ]);
  expect(m.asset).not.toHaveBeenCalled();
});

it("checks the request ceiling before writing private storage", async () => {
  m.count.mockResolvedValue(200);
  await expect(
    submitTemplateConversion("owner", {
      name: "Deck",
      clientId: null,
      requirements: "",
      fileName: "deck.pptx",
      bytes: await source(),
    }),
  ).rejects.toMatchObject({ status: 409 });
  expect(m.create).not.toHaveBeenCalled();
  expect(m.put).not.toHaveBeenCalled();
});
