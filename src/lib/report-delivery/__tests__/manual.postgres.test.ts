import { activeArchiveByToken } from "../../report-archives/service";
import { queueArchivedScheduledEmail } from "../../report-archives/queue";
import { deliverQueuedEmail } from "../../email-delivery";
import { saveAutomationLink } from "../../reporting-automation/service";
import { purgeExpiredArchives } from "../../report-archives/service";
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
const storage = vi.hoisted(() => ({ fail: false }));
vi.mock("../../email", () => ({
  FROM_ADDRESS: "NextReport <hello@nextreport.net>",
  getResendClient: () => ({ emails: { send: transport.send } }),
}));
vi.mock("../../storage", () => ({
  readReportFile: async () => {
    if (storage.fail) throw Error("private storage path unavailable");
    return Buffer.from("test deck");
  },
  saveReportFile: async (id: string) => `private/${id}.pptx`,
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
    storage.fail = false;
    vi.stubEnv("RESEND_API_KEY", "test_only_mock_transport");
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
  it("keeps the original private across reviewed sends and never revives a revoked copy", async () => {
    const privateReport = await prisma.report.update({
      where:{id:reportId}, data:{shareToken:null,summaryJson:JSON.stringify({version:1,campaigns:[]})},
    });
    digest = reportApprovalDigest(privateReport);
    expect((await sendManualReport(reportId,owner,input())).accepted).toBe(true);
    const first = await prisma.reportArchive.findFirstOrThrow({where:{clientId}});
    expect(transport.send.mock.calls[0][0].text).toContain("/r/a/" + first.publicToken);
    expect(transport.send.mock.calls[0][0].html).not.toContain("/r/null");
    await prisma.reportArchive.update({where:{id:first.id},data:{revokedAt:new Date()}});
    expect((await sendManualReport(reportId,owner,input())).accepted).toBe(true);
    const second = await prisma.reportArchive.findFirstOrThrow({where:{clientId,revokedAt:null}});
    expect(second.publicToken).not.toBe(first.publicToken);
    expect((await sendManualReport(reportId,owner,input())).accepted).toBe(true);
    expect(await prisma.reportArchive.count({where:{clientId}})).toBe(2);
    expect(await activeArchiveByToken(first.publicToken)).toBeNull();
    expect(await activeArchiveByToken(second.publicToken)).toBeTruthy();
    expect((await prisma.report.findUniqueOrThrow({where:{id:reportId}})).shareToken).toBeNull();
  });
  it("requires explicit file review for earlier browser-only edits",async () => {
    const earlier=await prisma.report.update({where:{id:reportId},data:{summaryJson:JSON.stringify({publishedAt:"2026-01-01"})}});
    digest=reportApprovalDigest(earlier);
    await expect(sendManualReport(reportId,owner,input())).rejects.toThrow("older PowerPoint");
    expect(transport.send).not.toHaveBeenCalled();
    expect((await sendManualReport(reportId,owner,{...input(),attachPptx:false})).accepted).toBe(true);
  });
  it("accepts one provider call and one task completion across concurrent same-request retries", async () => {
    const body = input();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => sendManualReport(reportId, owner, body)),
    );
    expect(results.some((result) => result.accepted)).toBe(true);
    expect(transport.send).toHaveBeenCalledTimes(1);
    const preserved = await prisma.reportArchive.findFirstOrThrow({
      where: { clientId },
    });
    expect(preserved.availableAt).not.toBeNull();
    expect(preserved.sentAt).not.toBeNull();
    expect(preserved.sendCount).toBe(1);
    expect(transport.send.mock.calls[0][0].text).toContain(
      `/r/a/${preserved.publicToken}`,
    );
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
  it("an expired removed archive cancels a queued email instead of falling back to a mutable report", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const body = input();
    await sendManualReport(reportId, owner, body);
    const a = await prisma.reportArchive.findFirstOrThrow({
      where: { clientId },
    });
    await prisma.reportArchive.update({
      where: { id: a.id },
      data: { expiresAt: new Date(0), protectedUntil: new Date(0) },
    });
    await prisma.emailDelivery.updateMany({
      where: { userId: owner },
      data: { createdAt: new Date(Date.now() - 8 * 86400000) },
    });
    await purgeExpiredArchives(new Date(), owner);
    vi.stubEnv("RESEND_API_KEY", "test_only_mock_transport");
    await expect(sendManualReport(reportId, owner, body)).rejects.toMatchObject(
      { status: 409 },
    );
    expect(transport.send).not.toHaveBeenCalled();
  });
  it.each([true, false])("delivers the exact scheduled attachment once and completes its frozen task (original private %s)", async (isPrivate) => {
    if (isPrivate) {
      digest = reportApprovalDigest(await prisma.report.update({
        where: { id: reportId }, data: { shareToken: null },
      }));
    }
    const routine = await saveNamedRoutine(
      clientId,
      owner,
      namedRoutineSchema.parse({
        name: "Scheduled weekly routine",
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
    const settings = {
      cadence: "WEEKLY",
      reportType: "WEEKLY",
      time: "09:00",
      timezone: "UTC",
      recipients: ["approved@example.test"],
    };
    const schedule = await prisma.reportSchedule.create({
      data: {
        clientId,
        cadence: "WEEKLY",
        settingsJson: JSON.stringify(settings),
        accountId: "test",
        currency: "USD",
        timezone: "UTC",
        nextRunAt: new Date(),
        enabled: true,
        runs: {
          create: {
            dueAt: new Date(),
            settingsJson: JSON.stringify({ settings }),
            status: "SENDING",
            approvalDigest: digest,
            approvedAt: new Date(),
            approvedById: owner,
          },
        },
      },
      include: { runs: true },
    });
    await prisma.report.update({
      where: { id: reportId },
      data: {
        requiresApproval: true,
        approvedAt: new Date(),
        scheduleRunId: schedule.runs[0].id,
      },
    });
    await saveAutomationLink(clientId, owner, {
      routineId: routine.id,
      scheduleId: schedule.id,
      expectedVersion: null,
      expectedCycleToken: routine.cycleToken,
    });
    const key = `scheduled-client:${schedule.runs[0].id}`;
    await queueArchivedScheduledEmail({
      key,
      userId: owner,
      reportId,
      digest,
      scheduleId: schedule.id,
      payload: (token) => ({
        to: settings.recipients,
        replyTo: `${owner}@example.test`,
        subject: "Approved report",
        text: `https://nextreport.net/r/a/${token}`,
        html: "<p>Approved report</p>",
      }),
    });
    expect((await deliverQueuedEmail(key)).accepted).toBe(true);
    expect((await deliverQueuedEmail(key)).accepted).toBe(true);
    expect(transport.send).toHaveBeenCalledTimes(1);
    expect(transport.send.mock.calls[0][0]).not.toHaveProperty(
      "routineDelivery",
    );
    expect(transport.send.mock.calls[0][0]).not.toHaveProperty("archiveToken");
    expect(
      await prisma.reportReminderCompletion.count({ where: { clientId } }),
    ).toBe(0);
    expect(
      await prisma.reportingRoutineCompletion.count({
        where: { routineId: routine.id },
      }),
    ).toBe(1);
    expect(
      (await prisma.reportArchive.findFirstOrThrow({ where: { clientId } }))
        .sendCount,
    ).toBe(1);
  });

  it("retains an ambiguous send across archive preparation failures and still enforces the provider deduplication deadline", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const body = input();
    const queued = await sendManualReport(reportId, owner, body);
    const started = new Date(Date.now() - 22 * 3600000);
    await prisma.emailDelivery.update({
      where: { key: queued.key },
      data: {
        status: "SENDING",
        createdAt: started,
        lastAttemptAt: started,
        leaseUntil: new Date(0),
      },
    });
    storage.fail = true;
    vi.stubEnv("RESEND_API_KEY", "test_only_mock_transport");
    const now = new Date();
    expect((await deliverQueuedEmail(queued.key, now)).accepted).toBe(false);
    const ambiguous = await prisma.emailDelivery.findUniqueOrThrow({
      where: { key: queued.key },
    });
    expect(ambiguous.status).toBe("SENDING");
    expect(ambiguous.createdAt).toEqual(started);
    expect(transport.send).not.toHaveBeenCalled();
    await deliverQueuedEmail(queued.key, new Date(now.getTime() + 2 * 3600000));
    expect(
      (
        await prisma.emailDelivery.findUniqueOrThrow({
          where: { key: queued.key },
        })
      ).status,
    ).toBe("REVIEW");
    expect(transport.send).not.toHaveBeenCalled();
  });
  it("retries a fresh preservation failure with the same intent before any provider call", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const body = input(),
      queued = await sendManualReport(reportId, owner, body);
    vi.stubEnv("RESEND_API_KEY", "test_only_mock_transport");
    storage.fail = true;
    expect((await deliverQueuedEmail(queued.key)).accepted).toBe(false);
    expect(
      (
        await prisma.emailDelivery.findUniqueOrThrow({
          where: { key: queued.key },
        })
      ).status,
    ).toBe("PENDING");
    expect(transport.send).not.toHaveBeenCalled();
    storage.fail = false;
    expect((await deliverQueuedEmail(queued.key)).accepted).toBe(true);
    expect(transport.send).toHaveBeenCalledTimes(1);
    expect(await prisma.emailDelivery.count({ where: { userId: owner } })).toBe(
      1,
    );
  });
  it("does not rerender or backfill an already queued legacy scheduled email", async () => {
    const key = `scheduled-client:legacy-${randomUUID()}`,
      payloadJson = JSON.stringify({
        to: ["legacy@example.test"],
        subject: "Approved old template",
        text: "Original frozen link",
        html: "Original frozen content",
      });
    await prisma.emailDelivery.create({
      data: { key, userId: owner, kind: "SCHEDULE_CLIENT", payloadJson },
    });
    await queueArchivedScheduledEmail({
      key,
      userId: owner,
      reportId,
      digest,
      scheduleId: "legacy",
      payload: () => {
        throw Error("Must not rerender legacy intent");
      },
    });
    expect(
      (await prisma.emailDelivery.findUniqueOrThrow({ where: { key } }))
        .payloadJson,
    ).toBe(payloadJson);
    expect(
      (await prisma.emailDelivery.findUniqueOrThrow({ where: { key } }))
        .archiveId,
    ).toBeNull();
    expect(await prisma.reportArchive.count({ where: { clientId } })).toBe(0);
  });
  it("keeps the preserved browser link available when provider acknowledgement is lost without claiming acceptance", async () => {
    transport.send.mockResolvedValue({ data: null });
    const result = await sendManualReport(reportId, owner, input());
    expect(result.accepted).toBe(false);
    const a = await prisma.reportArchive.findFirstOrThrow({
      where: { clientId },
    });
    expect(await activeArchiveByToken(a.publicToken)).not.toBeNull();
    expect(a.sentAt).toBeNull();
    expect(a.sendCount).toBe(0);
    expect(
      await prisma.reportReminderCompletion.count({ where: { clientId } }),
    ).toBe(0);
  });
  it("retains an active queued archive through transient delays within its policy window", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    await sendManualReport(reportId, owner, input());
    const a = await prisma.reportArchive.findFirstOrThrow({
      where: { clientId },
    });
    await prisma.reportArchive.update({
      where: { id: a.id },
      data: { protectedUntil: new Date(0) },
    });
    await purgeExpiredArchives(new Date(Date.now() + 2 * 86400000), owner);
    expect(
      await prisma.reportArchive.findUnique({ where: { id: a.id } }),
    ).not.toBeNull();
  });

  it("does not extend the preserved link's expiry on repeated failed provider attempts", async () => {
    transport.send.mockResolvedValue({
      error: { message: "Provider refused" },
    });
    const queued = await sendManualReport(reportId, owner, input()),
      before = await prisma.reportArchive.findFirstOrThrow({
        where: { clientId },
      }),
      intent = await prisma.emailDelivery.findUniqueOrThrow({
        where: { key: queued.key },
      });
    expect(intent.archivePreparedAt).not.toBeNull();
    await deliverQueuedEmail(queued.key, new Date(Date.now() + 3600000));
    const after = await prisma.reportArchive.findFirstOrThrow({
      where: { clientId },
    });
    expect(after.expiresAt).toEqual(before.expiresAt);
    expect(after.sendCount).toBe(0);
  });
});
