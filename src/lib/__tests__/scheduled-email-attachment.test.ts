import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  find: vi.fn(),
  run: vi.fn(),
  update: vi.fn(),
  send: vi.fn(),
  read: vi.fn(),
  guard: vi.fn(),
  tx: vi.fn(),
}));
vi.mock("../prisma", () => ({
  prisma: {
    emailDelivery: {
      findUnique: m.find,
      updateMany: m.update,
      update: m.update,
    },
    scheduledReportRun: { findUnique: m.run },
    $transaction: m.tx,
  },
}));
vi.mock("../email", () => ({
  FROM_ADDRESS: "reports@example.com",
  getResendClient: () => ({ emails: { send: m.send } }),
}));
vi.mock("../storage", () => ({ readReportFile: m.read }));
vi.mock("../report-schedules/delivery-guard", () => ({
  scheduledDeliveryIsCurrent: m.guard,
}));
import { deliverQueuedEmail } from "../email-delivery";
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("RESEND_API_KEY", "test");
  m.find.mockResolvedValue({
    key: "scheduled-client:run",
    kind: "SCHEDULE_CLIENT",
    userId: "owner",
    status: "PENDING",
    createdAt: new Date(),
    payloadJson: JSON.stringify({
      to: ["client@example.com"],
      replyTo:"agency@example.test",
      subject: "Report",
      text: "See attached report",
      html: "<p>Report</p>",
    }),
  });
  m.run.mockResolvedValue({
    schedule:{client:{user:{email:"agency@example.test",emailVerified:new Date()}}},
    report: { filePath: "private/deck.pptx", fileName: "report.pptx" },
  });
  m.guard.mockReturnValue(true);
  m.update.mockResolvedValue({ count: 1 });
  m.read.mockResolvedValue(Buffer.from("verified pptx"));
  m.send.mockResolvedValue({ data: { id: "message" }, error: null });
  m.tx.mockImplementation((fn) =>
    fn({ emailDelivery: { updateMany: async () => ({ count: 0 }) } }),
  );
});
it("attaches the approved private report with the durable email idempotency key", async () => {
  expect((await deliverQueuedEmail("scheduled-client:run")).accepted).toBe(
    true,
  );
  expect(m.read).toHaveBeenCalledWith("private/deck.pptx");
  expect(m.send).toHaveBeenCalledWith(
    expect.objectContaining({
      replyTo:"agency@example.test",
      attachments: [
        {
          filename: "report.pptx",
          content: Buffer.from("verified pptx").toString("base64"),
          contentType: expect.stringContaining("presentation"),
        },
      ],
    }),
    { idempotencyKey: "scheduled-client:run" },
  );
});
it("does not read or send a report whose approval is no longer current", async () => {
  m.guard.mockReturnValue(false);
  expect((await deliverQueuedEmail("scheduled-client:run")).cancelled).toBe(
    true,
  );
  expect(m.read).not.toHaveBeenCalled();
  expect(m.send).not.toHaveBeenCalled();
});
it("rechecks approval before reading the attachment and refuses oversized reports", async () => {
  m.guard.mockReturnValueOnce(true).mockReturnValueOnce(false);
  expect((await deliverQueuedEmail("scheduled-client:run")).accepted).toBe(
    false,
  );
  expect(m.send).not.toHaveBeenCalled();
  expect(m.read).not.toHaveBeenCalled();
  m.guard.mockReturnValue(true);
  m.read.mockResolvedValue(Buffer.alloc(20 * 1024 * 1024 + 1));
  expect((await deliverQueuedEmail("scheduled-client:run")).accepted).toBe(
    false,
  );
  expect(m.send).not.toHaveBeenCalled();
});
