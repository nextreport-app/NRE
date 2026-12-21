import { reportDeliverySummary } from "../../report-delivery-summary";
import { beforeEach, it, expect, vi } from "vitest";
import { reportApprovalDigest } from "../../report-schedules/approval";
const m = vi.hoisted(() => ({
  report: vi.fn(),
  recent: vi.fn(),
  pending: vi.fn(),
  intent: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  deliver: vi.fn(),
  lock: vi.fn(),
  schedules: vi.fn(),
}));
vi.mock("../../prisma", () => ({
  prisma: {
    report: { findFirst: m.report },
    reportSchedule: { findMany: m.schedules },
    emailDelivery: { findMany: m.recent, findFirst: m.pending },
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({
        $queryRaw: m.lock,
        report: { findFirst: m.report },
        emailDelivery: {
          findUnique: m.intent,
          findFirst: m.pending,
          count: m.count,
          create: m.create,
        },
      }),
  },
}));
vi.mock("../../report-archives/service",()=>({ensureArchiveRow:vi.fn().mockResolvedValue({id:"archive",publicToken:"archive-token"})}));
vi.mock("../../email-delivery", () => ({ deliverQueuedEmail: m.deliver }));
vi.mock("../../subscription", () => ({
  getSubscriptionStatus: () => ({ isBlocked: false }),
}));
import {
  manualReportEmailSchema,
  sendManualReport,
  reportEmailPreview,
} from "../manual";
const user = {
  id: "owner",
  email: "agency@example.test",
  emailVerified: new Date(),
  name: "Owner",
  agencyName: "Agency",
};
const report = {
  id: "report",
  clientId: "client",
  platform: "META",
  reportType: "WEEKLY",
  status: "COMPLETE",
  requiresApproval: false,
  filePath: "private/deck.pptx",
  fileName: "Report.pptx",
  shareToken: "share",
  summaryJson: null,
  displayName: null,
  emailsSent: 0,
  weekStart: null,
  weekEnd: null,
  client: { id: "client", accountName: "Business", userId: "owner", user },
};
const requestId = "11111111-1111-4111-8111-111111111111";
const input = () =>
  manualReportEmailSchema.parse({
    to: ["client@example.test"],
    requestId,
    attachPptx: true,
    expectedDigest: reportApprovalDigest(report),
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.report.mockResolvedValue(report);
  m.recent.mockResolvedValue([]);
  m.schedules.mockResolvedValue([]);
  m.pending.mockResolvedValue(null);
  m.intent.mockResolvedValue(null);
  m.count.mockResolvedValue(0);
  m.deliver.mockResolvedValue({ accepted: true });
});
it("queues immutable branded content with agency replies and bound report version", async () => {
  await sendManualReport("report", "owner", input());
  const event = m.create.mock.calls[0][0].data,
    payload = JSON.parse(event.payloadJson);
  expect(event.key).toBe(`report-manual:report:${requestId}`);
  expect(payload.replyTo).toBe(user.email);
  expect(payload.subject).toContain("Weekly Meta Ads Report");
  expect(payload.reportContext).toMatchObject({
    clientId: "client",
    reportId: "report",
    digest: reportApprovalDigest(report),
    attachPptx: true,
  });
  expect(m.deliver).toHaveBeenCalledWith(event.key);
});
it("deduplicates recipients across To/CC/BCC and enforces a combined cap", () => {
  expect(
    manualReportEmailSchema.parse({
      to: [" A@example.test ", "a@example.test"],
      cc: ["a@example.test", "b@example.test"],
      bcc: ["b@example.test", "c@example.test"],
    }),
  ).toMatchObject({
    to: ["a@example.test"],
    cc: ["b@example.test"],
    bcc: ["c@example.test"],
  });
  expect(
    manualReportEmailSchema.safeParse({
      to: ["a@example.test"],
      bcc: Array.from({ length: 5 }, (_, i) => `b${i}@example.test`),
    }).success,
  ).toBe(false);
});
it("rejects foreign, unverified, changed or scheduled reports before sending", async () => {
  m.report.mockResolvedValue(null);
  await expect(sendManualReport("report", "other", input())).rejects.toThrow(
    "Not found",
  );
  m.report.mockResolvedValue({
    ...report,
    client: { ...report.client, user: { ...user, emailVerified: null } },
  });
  await expect(sendManualReport("report", "owner", input())).rejects.toThrow(
    "Verify",
  );
  m.report.mockResolvedValue({ ...report, summaryJson: "{}" });
  await expect(sendManualReport("report", "owner", input())).rejects.toThrow(
    "changed",
  );
  m.report.mockResolvedValue({ ...report, requiresApproval: true });
  await expect(sendManualReport("report", "owner", input())).rejects.toThrow(
    "scheduled",
  );
  expect(m.deliver).not.toHaveBeenCalled();
});
it("reuses a queued intent without creating a second email and rejects a changed retry", async () => {
  await sendManualReport("report", "owner", input());
  const original = m.create.mock.calls[0][0].data;
  m.create.mockClear();
  m.intent.mockResolvedValue(original);
  await sendManualReport("report", "owner", input());
  expect(m.create).not.toHaveBeenCalled();
  await expect(
    sendManualReport("report", "owner", { ...input(), message: "different" }),
  ).rejects.toThrow("different settings");
});
it("does not create another intent while delivery is pending or at the report limit", async () => {
  m.pending.mockResolvedValue({
    key: "other",
    status: "SENDING",
    payloadJson: "{}",
  });
  await expect(sendManualReport("report", "owner", input())).rejects.toThrow(
    "already pending",
  );
  m.pending.mockResolvedValue(null);
  m.count.mockResolvedValue(10);
  await expect(sendManualReport("report", "owner", input())).rejects.toThrow(
    "ten-email limit",
  );
  expect(m.deliver).not.toHaveBeenCalled();
});
it("restores pending settings after a refresh without exposing another client’s recipients", async () => {
  const pending = {
    to: ["client@example.test"],
    subject: "Review",
    reportContext: {
      clientId: "client",
      reportId: "report",
      digest: reportApprovalDigest(report),
      attachPptx: true,
      message: "Hello",
    },
  };
  m.pending.mockResolvedValue({
    key: `report-manual:report:${requestId}`,
    status: "PENDING",
    payloadJson: JSON.stringify(pending),
  });
  const view = await reportEmailPreview("report", "owner");
  expect(view.pending?.settings).toMatchObject({
    message: "Hello",
    requestId,
    attachPptx: true,
  });
  m.recent.mockResolvedValue([
    {
      payloadJson: JSON.stringify({
        ...pending,
        reportContext: { clientId: "foreign" },
      }),
    },
  ]);
  expect((await reportEmailPreview("report", "owner")).recipients.to).toEqual(
    [],
  );
});

it("prefills recipients from an unambiguous matching saved automation", async () => {
  m.schedules.mockResolvedValue([
    {
      clientId: "client",
      enabled: true,
      cadence: "FORTNIGHTLY",
      settingsJson: JSON.stringify({
        reportType: "WEEKLY",
        recipients: ["saved@example.test"],
      }),
    },
  ]);
  expect((await reportEmailPreview("report", "owner")).recipients.to).toEqual([
    "saved@example.test",
  ]);
  m.schedules.mockResolvedValue([
    {
      clientId: "client",
      enabled: true,
      cadence: "FORTNIGHTLY",
      settingsJson: JSON.stringify({
        reportType: "WEEKLY",
        recipients: ["saved@example.test"],
      }),
    },
    {
      clientId: "client",
      enabled: true,
      cadence: "WEEKLY",
      settingsJson: JSON.stringify({
        reportType: "WEEKLY",
        recipients: ["different@example.test"],
      }),
    },
  ]);
  expect((await reportEmailPreview("report", "owner")).recipients.to).toEqual(
    [],
  );
});

it("replays an existing immutable intent across template and branding updates", async () => {
  await sendManualReport("report", "owner", input());
  const original = m.create.mock.calls[0][0].data;
  const payload = JSON.parse(original.payloadJson);
  payload.html = "<p>Previous template version</p>";
  payload.text = "Original frozen content";
  m.intent.mockResolvedValue({
    ...original,
    payloadJson: JSON.stringify(payload),
  });
  m.create.mockClear();
  expect((await sendManualReport("report", "owner", input())).accepted).toBe(
    true,
  );
  expect(m.create).not.toHaveBeenCalled();
});

it("labels audience, creative and website report emails from their saved source/type", () => {
  const fields = { summaryJson: null, weekStart: null, weekEnd: null };
  expect(
    reportDeliverySummary({ ...fields, reportType: "CREATIVE" }).reportType,
  ).toBe("Creative performance");
  expect(
    reportDeliverySummary({ ...fields, reportType: "BREAKDOWN" }).reportType,
  ).toBe("Audience breakdown");
  expect(
    reportDeliverySummary({
      ...fields,
      reportType: "WEBSITE",
      platform: "SEARCH_CONSOLE",
    }).reportType,
  ).toBe("Search performance");
});
