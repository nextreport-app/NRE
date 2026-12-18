/** Opt-in disposable localhost DB; the email transport is always mocked. */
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
const transport = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("../../email", () => ({
  FROM_ADDRESS: "NextReport <hello@nextreport.in>",
  getResendClient: () => ({ emails: { send: transport.send } }),
}));
vi.mock("../../storage", () => ({
  readReportFile: async () => Buffer.from("test deck"),
}));
import { prisma } from "../../prisma";
import {
  manualReportEmailSchema,
  sendManualReport,
  reportEmailPreview,
  cancelManualReportEmail,
} from "../manual";
import { reportApprovalDigest } from "../../report-schedules/approval";
const url = process.env.REPORTING_DESK_TEST_DATABASE_URL,
  owner = `delivery_${randomUUID()}`,
  clientId = `client_${randomUUID()}`;
let created = false,
  reportId = "",
  digest = "";
describe.skipIf(!url)("manual reporting delivery on real PostgreSQL", () => {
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
        emailVerified: new Date(),
        planId: "professional",
        paidThrough: new Date(Date.now() + 86400000),
      },
    });
    created = true;
    vi.stubEnv("RESEND_API_KEY", "test_only_mock_transport");
  });
  beforeEach(async () => {
    transport.send.mockReset();
    transport.send.mockResolvedValue({ data: { id: "test-provider" } });
    await prisma.emailDelivery.deleteMany({ where: { userId: owner } });
    await prisma.client.deleteMany({ where: { userId: owner } });
    await prisma.client.create({
      data: {
        id: clientId,
        userId: owner,
        accountName: "Disposable client",
        reportReminder: {
          create: {
            reportPlatform: "META",
            reportType: "WEEKLY",
            enabled: true,
            emailEnabled: false,
            cadence: "WEEKLY",
            intervalDays: 7,
            monthDay: 1,
            time: "09:00",
            timezone: "UTC",
            nextDueAt: new Date(Date.now() - 86400000),
            cycleToken: "cycle",
            configuredAt: new Date(Date.now() - 86400000),
          },
        },
      },
    });
    const report = await prisma.report.create({
      data: {
        clientId,
        status: "COMPLETE",
        reportType: "WEEKLY",
        platform: "META",
        shareToken: randomUUID(),
        fileName: "Report.pptx",
        filePath: "private/test.pptx",
      },
    });
    reportId = report.id;
    digest = reportApprovalDigest(report);
  });
  afterAll(async () => {
    if (created) {
      await prisma.emailDelivery.deleteMany({ where: { userId: owner } });
      await prisma.user.delete({ where: { id: owner } });
    }
    await prisma.$disconnect();
    vi.unstubAllEnvs();
  });
  const input = (requestId = randomUUID()) =>
    manualReportEmailSchema.parse({
      to: ["client@example.test"],
      requestId,
      expectedDigest: digest,
      attachPptx: true,
      message: "Hello",
    });
  it("accepts one provider call and one task completion across concurrent same-request retries", async () => {
    const body = input();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => sendManualReport(reportId, owner, body)),
    );
    expect(results.some((result) => result.accepted)).toBe(true);
    expect(transport.send).toHaveBeenCalledTimes(1);
    expect(await prisma.emailDelivery.count({ where: { userId: owner } })).toBe(
      1,
    );
    expect(
      (await prisma.report.findUniqueOrThrow({ where: { id: reportId } }))
        .emailsSent,
    ).toBe(1);
    expect(
      await prisma.reportReminderCompletion.count({ where: { clientId } }),
    ).toBe(1);
    expect(transport.send.mock.calls[0][0].replyTo).toBe(
      `${owner}@example.test`,
    );
    await sendManualReport(reportId, owner, body);
    expect(transport.send).toHaveBeenCalledTimes(1);
  });
  it("recovers a pending send after refresh, rejects changed settings, and safely cancels only queued mail", async () => {
    transport.send.mockResolvedValue({
      error: { message: "Provider refused" },
    });
    const body = input();
    expect((await sendManualReport(reportId, owner, body)).accepted).toBe(
      false,
    );
    const pending = (await reportEmailPreview(reportId, owner)).pending;
    expect(pending?.settings).toMatchObject({
      requestId: body.requestId,
      message: "Hello",
    });
    await expect(
      sendManualReport(reportId, owner, { ...body, message: "Different" }),
    ).rejects.toThrow("different settings");
    await expect(sendManualReport(reportId, owner, input())).rejects.toThrow(
      "already pending",
    );
    expect(
      await prisma.reportReminderCompletion.count({ where: { clientId } }),
    ).toBe(0);
    expect(
      (await cancelManualReportEmail(reportId, owner, body.requestId!))
        .cancelled,
    ).toBe(true);
    expect((await reportEmailPreview(reportId, owner)).pending).toBeNull();
  });
  it("preserves an ambiguous attempt, blocks cancellation and retries with the same provider key", async () => {
    transport.send.mockRejectedValueOnce(Error("Network interrupted"));
    const body = input();
    const first = await sendManualReport(reportId, owner, body);
    expect(first.accepted).toBe(false);
    await expect(
      cancelManualReportEmail(reportId, owner, body.requestId!),
    ).rejects.toThrow("not currently sending");
    expect((await sendManualReport(reportId, owner, body)).busy).toBe(true);
    expect(transport.send).toHaveBeenCalledTimes(1);
    await prisma.emailDelivery.update({
      where: { key: first.key },
      data: { leaseUntil: new Date(Date.now() - 1000) },
    });
    transport.send.mockResolvedValue({ data: { id: "same-provider-key" } });
    expect((await sendManualReport(reportId, owner, body)).accepted).toBe(true);
    expect(transport.send.mock.calls[0][1]).toEqual(
      transport.send.mock.calls[1][1],
    );
    expect(
      (await prisma.report.findUniqueOrThrow({ where: { id: reportId } }))
        .emailsSent,
    ).toBe(1);
  });
  it("reuses frozen email content when a deployment changes the rendering template", async () => {
    transport.send.mockResolvedValue({ error: { message: "Rejected" } });
    const body = input();
    const first = await sendManualReport(reportId, owner, body);
    const stored = await prisma.emailDelivery.findUniqueOrThrow({
      where: { key: first.key },
    });
    const payload = JSON.parse(stored.payloadJson);
    payload.html = "<p>Previously prepared content</p>";
    payload.text = "Previously prepared text";
    await prisma.emailDelivery.update({
      where: { key: first.key },
      data: {
        payloadJson: JSON.stringify(payload),
        leaseUntil: new Date(Date.now() - 1000),
      },
    });
    transport.send.mockResolvedValue({ data: { id: "accepted-frozen" } });
    expect((await sendManualReport(reportId, owner, body)).accepted).toBe(true);
    expect(transport.send.mock.calls[1][0].html).toBe(payload.html);
    expect(
      (
        await prisma.emailDelivery.findUniqueOrThrow({
          where: { key: first.key },
        })
      ).payloadJson,
    ).toBe(JSON.stringify(payload));
  });
  it("never reveals or sends another owner’s report", async () => {
    await expect(reportEmailPreview(reportId, "foreign-owner")).rejects.toThrow(
      "Not found",
    );
    await expect(
      sendManualReport(reportId, "foreign-owner", input()),
    ).rejects.toThrow("Not found");
    expect(transport.send).not.toHaveBeenCalled();
  });
});
