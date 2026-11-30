import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  tx: vi.fn(),
  lock: vi.fn(),
  user: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  put: vi.fn(),
  validate: vi.fn(),
  preview: vi.fn(),
  queue: vi.fn(),
}));
vi.mock("../../prisma", () => ({
  prisma: {
    $transaction: m.tx,
    $queryRaw: m.lock,
    user: { findUniqueOrThrow: m.user },
    agencyTemplate: {
      count: m.count,
      create: m.create,
      update: m.update,
      deleteMany: m.remove,
    },
  },
}));
vi.mock("@vercel/blob", () => ({ put: m.put }));
vi.mock("../../subscription", () => ({
  getSubscriptionStatus: () => ({ isBlocked: false }),
}));
vi.mock("../../agency-templates/validate", () => ({
  validateAgencyTemplate: m.validate,
}));
vi.mock("../../agency-templates/preview", () => ({
  renderAgencyTemplatePreview: m.preview,
}));
vi.mock("../../blob-deletion-outbox", () => ({ queueBlobDeletions: m.queue }));
import { prisma } from "../../prisma";
import { uploadAgencyTemplate } from "../../agency-templates/upload";
beforeEach(() => {
  vi.clearAllMocks();
  m.tx.mockImplementation((fn: (tx: typeof prisma) => unknown) => fn(prisma));
  m.user.mockResolvedValue({ emailVerified: new Date() });
  m.count.mockResolvedValue(0);
  m.validate.mockResolvedValue({
    digest: "validated-digest",
    buffer: Buffer.from("validated-template"),
  });
  m.preview.mockResolvedValue(Buffer.from("rendered-preview"));
  m.put.mockResolvedValue({ url: "https://private.test/file" });
});
it("validates and renders managed output but keeps it unselectable until staff publication", async () => {
  await uploadAgencyTemplate(
    "owner",
    "Converted",
    "DARK",
    Buffer.from("input"),
    { staffReview: true },
  );
  expect(m.create.mock.calls[0][0].data.status).toBe("STAFF_UPLOADING");
  expect(m.validate).toHaveBeenCalled();
  expect(m.preview).toHaveBeenCalledWith(
    Buffer.from("validated-template"),
    "DARK",
  );
  expect(m.update.mock.calls[0][0].data.status).toBe("STAFF_REVIEW");
  expect(m.update.mock.calls[0][0].data.approvedAt).toBeUndefined();
  expect(m.count).not.toHaveBeenCalled();
  expect(m.put.mock.calls.every((call) => call[2].access === "private")).toBe(
    true,
  );
});
it("keeps the existing self-service styling capacity rule", async () => {
  m.count.mockResolvedValue(10);
  await expect(
    uploadAgencyTemplate("owner", "Style", "DARK", Buffer.from("input")),
  ).rejects.toMatchObject({ status: 409 });
  expect(m.put).not.toHaveBeenCalled();
});
it("does not create a managed asset when mapped template validation fails", async () => {
  m.validate.mockRejectedValue(new Error("unmapped placeholders"));
  await expect(
    uploadAgencyTemplate("owner", "Converted", "DARK", Buffer.from("input"), {
      staffReview: true,
    }),
  ).rejects.toThrow("unmapped placeholders");
  expect(m.create).not.toHaveBeenCalled();
  expect(m.put).not.toHaveBeenCalled();
});
it("queues cleanup rather than publishing when sample rendering fails", async () => {
  m.preview.mockRejectedValue(new Error("render failed"));
  await expect(
    uploadAgencyTemplate("owner", "Converted", "DARK", Buffer.from("input"), {
      staffReview: true,
    }),
  ).rejects.toThrow("render failed");
  expect(m.queue).toHaveBeenCalled();
  expect(m.update).not.toHaveBeenCalled();
});
