import { clientDeliverySettingsSchema } from "../../client-delivery-profile/model";
import { saveClientDeliveryProfile } from "../../client-delivery-profile/service";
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
import {
  namedRoutineSchema,
  saveNamedRoutine,
} from "../../reporting-routines/service";
import { localDate } from "../../report-schedules/calendar";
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
  it("freezes a selected named routine into the intent and completes only that task after acceptance", async () => {
    const routine = await saveNamedRoutine(
      clientId,
      owner,
      namedRoutineSchema.parse({
        name: "Weekly review",
        settings: {
          expectedCycleToken: null,
          reportPlatform: "META",
          reportType: "WEEKLY",
          cadence: "WEEKLY",
          firstDate: localDate(new Date(), "UTC"),
          time: "09:00",
          timezone: "UTC",
        },
      }),
    );
    const body = { ...input(), routineId: routine.id };
    expect((await sendManualReport(reportId, owner, body)).accepted).toBe(true);
    const intent = await prisma.emailDelivery.findFirstOrThrow({
      where: { userId: owner },
    });
    expect(JSON.parse(intent.payloadJson).reportContext).toMatchObject({
      routineId: routine.id,
      routineCycleToken: routine.cycleToken,
    });
    expect(
      await prisma.reportingRoutineCompletion.count({
        where: { routineId: routine.id },
      }),
    ).toBe(1);
    expect(
      await prisma.reportReminderCompletion.count({ where: { clientId } }),
    ).toBe(0);
    await sendManualReport(reportId, owner, body);
    expect(transport.send).toHaveBeenCalledTimes(1);
    await expect(
      sendManualReport(reportId, owner, {
        ...input(),
        routineId: "foreign-routine",
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("cancels a queued selected routine when its cycle changes before the provider attempt", async () => {
    const routine = await saveNamedRoutine(
      clientId,
      owner,
      namedRoutineSchema.parse({
        name: "Weekly review",
        settings: {
          expectedCycleToken: null,
          reportPlatform: "META",
          reportType: "WEEKLY",
          cadence: "WEEKLY",
          firstDate: localDate(new Date(), "UTC"),
          time: "09:00",
          timezone: "UTC",
        },
      }),
    );
    vi.stubEnv("RESEND_API_KEY", "");
    const body = { ...input(), routineId: routine.id };
    expect((await sendManualReport(reportId, owner, body)).accepted).toBe(
      false,
    );
    await prisma.reportingRoutine.update({
      where: { id: routine.id },
      data: { cycleToken: "changed" },
    });
    vi.stubEnv("RESEND_API_KEY", "test_only_mock_transport");
    await expect(sendManualReport(reportId, owner, body)).rejects.toMatchObject(
      { status: 409 },
    );
    expect(transport.send).not.toHaveBeenCalled();
    expect(
      (
        await prisma.emailDelivery.findFirstOrThrow({
          where: { userId: owner },
        })
      ).status,
    ).toBe("CANCELLED");
  });
  it("safely recovers an accepted one-time routine send after a lost response, including hash-keyed requests", async () => {
    const routine = await saveNamedRoutine(
      clientId,
      owner,
      namedRoutineSchema.parse({
        name: "One-time review",
        settings: {
          expectedCycleToken: null,
          reportPlatform: "META",
          reportType: "WEEKLY",
          cadence: "ONCE",
          firstDate: localDate(new Date(), "UTC"),
          time: "09:00",
          timezone: "UTC",
        },
      }),
    );
    const body = { ...input(), requestId: undefined, routineId: routine.id };
    const first = await sendManualReport(reportId, owner, body);
    expect(first.accepted).toBe(true);
    expect(
      (
        await prisma.reportingRoutine.findUniqueOrThrow({
          where: { id: routine.id },
        })
      ).enabled,
    ).toBe(false);
    const retry = await sendManualReport(reportId, owner, body);
    expect(retry.accepted).toBe(true);
    expect(retry.key).toBe(first.key);
    expect(transport.send).toHaveBeenCalledTimes(1);
  });
  it("uses client recipient defaults ahead of past sends and keeps BCC, note and attachment preference separate", async () => {
    await sendManualReport(reportId, owner, input());
    const settings = clientDeliverySettingsSchema.parse({
      to: ["new@example.test"],
      cc: ["copy@example.test"],
      bcc: ["hidden@example.test"],
      message: "Reusable note",
      attachPptx: false,
    });
    await saveClientDeliveryProfile(clientId, owner, settings, null);
    const preview = await reportEmailPreview(reportId, owner);
    expect(preview.recipients).toEqual({
      to: settings.to,
      cc: settings.cc,
      bcc: settings.bcc,
    });
    expect(preview.deliveryDefaults).toEqual({
      message: "Reusable note",
      attachPptx: false,
      source: "CLIENT_PROFILE",
    });
    expect(transport.send).toHaveBeenCalledTimes(1);
    expect(reportApprovalDigest(preview.report)).toBe(digest);
  });
  it("keeps an intentionally cleared saved profile blank instead of reviving past recipients", async () => {
    await sendManualReport(reportId, owner, input());
    await saveClientDeliveryProfile(
      clientId,
      owner,
      clientDeliverySettingsSchema.parse({ to: [] }),
      null,
    );
    const preview = await reportEmailPreview(reportId, owner);
    expect(preview.recipients).toEqual({ to: [], cc: [], bcc: [] });
    expect(preview.deliveryDefaults.source).toBe("CLIENT_PROFILE");
  });
  it("changing a client profile leaves a queued email and approved schedule unchanged", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const body = {
      ...input(),
      cc: ["oldcopy@example.test"],
      bcc: ["oldhidden@example.test"],
    };
    expect((await sendManualReport(reportId, owner, body)).accepted).toBe(
      false,
    );
    const intent = await prisma.emailDelivery.findFirstOrThrow({
      where: { userId: owner },
    });
    const schedule = await prisma.reportSchedule.create({
      data: {
        clientId,
        cadence: "WEEKLY",
        settingsJson: JSON.stringify({ recipients: ["approved@example.test"] }),
        accountId: "test",
        currency: "USD",
        timezone: "UTC",
        nextRunAt: new Date(),
        runs: {
          create: {
            dueAt: new Date(),
            settingsJson: JSON.stringify({
              settings: { recipients: ["approved@example.test"] },
            }),
            status: "APPROVED",
            approvedAt: new Date(),
            approvedById: owner,
            approvalDigest: "approved-digest",
          },
        },
      },
      include: { runs: true },
    });
    await saveClientDeliveryProfile(
      clientId,
      owner,
      clientDeliverySettingsSchema.parse({
        to: ["new@example.test"],
        message: "New message",
        attachPptx: false,
      }),
      null,
    );
    const preview = await reportEmailPreview(reportId, owner);
    expect(preview.pending?.settings).toMatchObject({
      to: body.to,
      cc: body.cc,
      bcc: body.bcc,
      message: "Hello",
      attachPptx: true,
      requestId: body.requestId,
    });
    expect(
      (
        await prisma.emailDelivery.findUniqueOrThrow({
          where: { key: intent.key },
        })
      ).payloadJson,
    ).toBe(intent.payloadJson);
    const unchanged = await prisma.reportSchedule.findUniqueOrThrow({
      where: { id: schedule.id },
      include: { runs: true },
    });
    expect(unchanged.settingsJson).toBe(schedule.settingsJson);
    expect(unchanged.runs[0].approvalDigest).toBe("approved-digest");
    expect(unchanged.runs[0].settingsJson).toBe(schedule.runs[0].settingsJson);
    vi.stubEnv("RESEND_API_KEY", "test_only_mock_transport");
    expect((await sendManualReport(reportId, owner, body)).accepted).toBe(true);
    expect(transport.send.mock.calls[0][0]).toMatchObject({
      to: body.to,
      cc: body.cc,
      bcc: body.bcc,
    });
  });
});
