import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  find: vi.fn(),
  request: vi.fn(),
  update: vi.fn(),
  send: vi.fn(),
  read: vi.fn(),
  tx: vi.fn(),
}));
vi.mock("../prisma", () => ({
  prisma: {
    emailDelivery: { findUnique: m.find, updateMany: m.update },
    templateConversionRequest: { findFirst: m.request },
    $transaction: m.tx,
  },
}));
vi.mock("../email", () => ({
  FROM_ADDRESS: "hello@example.test",
  getResendClient: () => ({ emails: { send: m.send } }),
}));
vi.mock("../storage", () => ({ readReportFile: m.read }));
import { deliverQueuedEmail } from "../email-delivery";
const key = "template-submission:request:owner";
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("RESEND_API_KEY", "fake");
  m.find.mockResolvedValue({
    key,
    kind: "TEMPLATE_RECEIPT",
    userId: "owner",
    status: "PENDING",
    createdAt: new Date(),
    payloadJson: JSON.stringify({
      to: ["owner@example.test"],
      subject: "Received",
      text: "Receipt",
      html: "<p>Receipt</p>",
      templateSource: "request",
    }),
  });
  m.request.mockResolvedValue({
    sourcePath: "private-source",
    originalFileName: "original.pptx",
    user: { email: "owner@example.test" },
  });
  m.update.mockResolvedValue({ count: 1 });
  m.read.mockResolvedValue(Buffer.from("original bytes"));
  m.send.mockResolvedValue({ data: { id: "provider-id" }, error: null });
  m.tx.mockImplementation(
    (fn: (tx: { emailDelivery: { updateMany: typeof m.update } }) => unknown) =>
      fn({ emailDelivery: { updateMany: m.update } }),
  );
});
it("attaches the original private PPTX and keeps the source reference out of provider fields", async () => {
  expect((await deliverQueuedEmail(key)).accepted).toBe(true);
  expect(m.request).toHaveBeenCalledWith({
    where: { id: "request", userId: "owner", status: { not: "UPLOADING" } },
    include: { user: { select: { email: true } } },
  });
  expect(m.read).toHaveBeenCalledWith("private-source");
  const [payload, options] = m.send.mock.calls[0];
  expect(payload.attachments).toEqual([
    {
      filename: "original.pptx",
      content: Buffer.from("original bytes").toString("base64"),
      contentType: expect.stringContaining("presentation"),
    },
  ]);
  expect(payload).not.toHaveProperty("templateSource");
  expect(options).toEqual({ idempotencyKey: key });
});
it.each(["deleted request", "changed recipient"])(
  "cancels safely for %s",
  async (reason) => {
    m.request.mockResolvedValue(
      reason === "deleted request"
        ? null
        : {
            sourcePath: "private-source",
            originalFileName: "original.pptx",
            user: { email: "other@example.test" },
          },
    );
    expect((await deliverQueuedEmail(key)).cancelled).toBe(true);
    expect(m.send).not.toHaveBeenCalled();
    expect(m.read).not.toHaveBeenCalled();
  },
);
it("keeps a provider rejection retryable rather than reporting a sent receipt", async () => {
  m.send.mockResolvedValue({ error: { message: "retry later" } });
  expect((await deliverQueuedEmail(key)).accepted).toBe(false);
  expect(m.update).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        status: "PENDING",
        lastError: "retry later",
      }),
    }),
  );
});
it("does not resend an already accepted receipt", async () => {
  m.find.mockResolvedValue({ status: "ACCEPTED" });
  expect((await deliverQueuedEmail(key)).alreadyAccepted).toBe(true);
  expect(m.send).not.toHaveBeenCalled();
});
it("sends staff the same source attachment at the configured queue destination", async () => {
  m.find.mockResolvedValue({
    key: "template-submission:request:team",
    kind: "TEMPLATE_TEAM",
    userId: "owner",
    status: "PENDING",
    createdAt: new Date(),
    payloadJson: JSON.stringify({
      to: ["staff@example.test"],
      subject: "New template",
      text: "Review",
      html: "<p>Review</p>",
      templateSource: "request",
    }),
  });
  expect(
    (await deliverQueuedEmail("template-submission:request:team")).accepted,
  ).toBe(true);
  expect(m.send.mock.calls[0][0]).toMatchObject({
    to: ["staff@example.test"],
    attachments: [{ filename: "original.pptx" }],
  });
});
it("leaves the intent queued when email is not configured", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  expect((await deliverQueuedEmail(key)).accepted).toBe(false);
  expect(m.send).not.toHaveBeenCalled();
  expect(m.read).not.toHaveBeenCalled();
});
