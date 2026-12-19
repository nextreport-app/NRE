import { beforeEach, it, expect, vi } from "vitest";
import { reportApprovalDigest } from "../../report-schedules/approval";
const m = vi.hoisted(() => ({
  find: vi.fn(),
  update: vi.fn(),
  report: vi.fn(),
  send: vi.fn(),
  read: vi.fn(),
  record: vi.fn(),
  reportUpdate: vi.fn(),
}));
vi.mock("../../prisma", () => ({
  prisma: {
    emailDelivery: { findUnique: m.find, updateMany: m.update },
    report: { findFirst: m.report },
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({
        emailDelivery: { updateMany: m.update },
        report: { findFirst: m.report, update: m.reportUpdate },
      }),
  },
}));
vi.mock("../../email", () => ({
  FROM_ADDRESS: "NextReport <hello@nextreport.net>",
  getResendClient: () => ({ emails: { send: m.send } }),
}));
vi.mock("../../storage", () => ({ readReportFile: m.read }));
vi.mock("../../subscription", () => ({
  getSubscriptionStatus: () => ({ isBlocked: false }),
}));
vi.mock("../../report-reminders/completion", () => ({
  recordReportSent: m.record,
}));
import { deliverQueuedEmail } from "../../email-delivery";
const now = new Date(),
  key = "report-manual:report:11111111-1111-4111-8111-111111111111";
const report = {
  id: "report",
  clientId: "client",
  platform: "META",
  reportType: "WEEKLY",
  status: "COMPLETE",
  createdAt: now,
  requiresApproval: false,
  filePath: "private/deck.pptx",
  fileName: "Report.pptx",
  shareToken: "share",
  summaryJson: null,
  displayName: null,
  client: { user: { email: "agency@example.test", emailVerified: now } },
};
const payload = () => ({
  to: ["client@example.test"],
  cc: ["cc@example.test"],
  bcc: ["hidden@example.test"],
  replyTo: "agency@example.test",
  subject: "Report",
  text: "Reviewed report",
  html: "<p>Reviewed report</p>",
  reportContext: {
    clientId: "client",
    reportId: "report",
    digest: reportApprovalDigest(report),
    attachPptx: true,
  },
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RESEND_API_KEY", "local_test_only");
  m.find.mockResolvedValue({
    key,
    kind: "REPORT_MANUAL",
    userId: "owner",
    status: "PENDING",
    payloadJson: JSON.stringify(payload()),
  });
  m.report.mockResolvedValue(report);
  m.read.mockResolvedValue(Buffer.from("PPTX test bytes"));
  m.update.mockResolvedValue({ count: 1 });
  m.send.mockResolvedValue({ data: { id: "provider-id" } });
});
it("sends the reviewed attachment once with agency replies, preserves BCC and records scoped completion only after acceptance", async () => {
  expect((await deliverQueuedEmail(key, now)).accepted).toBe(true);
  const [message, options] = m.send.mock.calls[0];
  expect(message.replyTo).toBe("agency@example.test");
  expect(message.bcc).toEqual(["hidden@example.test"]);
  expect(message.attachments[0].filename).toBe("Report.pptx");
  expect(message).not.toHaveProperty("reportContext");
  expect(options.idempotencyKey).toBe(key);
  expect(m.reportUpdate).toHaveBeenCalledWith({
    where: { id: "report" },
    data: { emailsSent: { increment: 1 } },
  });
  expect(m.record).toHaveBeenCalledWith(
    expect.anything(),
    "client",
    expect.any(Date),
    expect.objectContaining({
      source: "EMAIL",
      reportId: "report",
      platform: "META",
      reportType: "WEEKLY",
    }),
  );
});
it("does not send or complete a stale, revoked, unverified or foreign report", async () => {
  for (const value of [
    null,
    { ...report, shareToken: null },
    { ...report, summaryJson: "changed" },
    {
      ...report,
      client: { user: { email: "agency@example.test", emailVerified: null } },
    },
  ]) {
    m.report.mockResolvedValue(value);
    expect((await deliverQueuedEmail(key, now)).cancelled).toBe(true);
  }
  expect(m.send).not.toHaveBeenCalled();
  expect(m.record).not.toHaveBeenCalled();
});
it("does not count a rejection or ambiguous provider response as a completed send", async () => {
  m.send.mockResolvedValue({ error: { message: "Provider rejected" } });
  expect((await deliverQueuedEmail(key, now)).accepted).toBe(false);
  expect(m.record).not.toHaveBeenCalled();
  m.send.mockResolvedValue({ data: null });
  expect((await deliverQueuedEmail(key, now)).accepted).toBe(false);
  expect(m.reportUpdate).not.toHaveBeenCalled();
});
it("returns accepted retries without sending another email", async () => {
  m.find.mockResolvedValue({ key, status: "ACCEPTED" });
  expect(await deliverQueuedEmail(key, now)).toEqual({
    accepted: true,
    alreadyAccepted: true,
  });
  expect(m.send).not.toHaveBeenCalled();
  expect(m.record).not.toHaveBeenCalled();
});
it("preserves uncertain delivery for review when the report changes after an earlier attempt", async () => {
  m.find.mockResolvedValue({
    key,
    kind: "REPORT_MANUAL",
    userId: "owner",
    status: "SENDING",
    createdAt: now,
    lastAttemptAt: now,
    leaseUntil: new Date(now.getTime() - 1000),
    payloadJson: JSON.stringify(payload()),
  });
  m.report.mockResolvedValue(null);
  expect((await deliverQueuedEmail(key, now)).accepted).toBe(false);
  expect(m.update).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ status: "REVIEW" }),
    }),
  );
  expect(m.send).not.toHaveBeenCalled();
});
it("supports link-only delivery without fetching a file", async () => {
  const message = payload();
  message.reportContext.attachPptx = false;
  m.find.mockResolvedValue({
    key,
    kind: "REPORT_MANUAL",
    userId: "owner",
    status: "PENDING",
    payloadJson: JSON.stringify(message),
  });
  expect((await deliverQueuedEmail(key, now)).accepted).toBe(true);
  expect(m.read).not.toHaveBeenCalled();
  expect(m.send.mock.calls[0][0]).not.toHaveProperty("attachments");
});
