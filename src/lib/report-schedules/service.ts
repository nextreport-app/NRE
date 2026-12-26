import { monthlyBinding, loadMonthlyClient, type MonthlyContext } from "./monthly-config";
import { dataReadyAt, monthlyDraftData } from "./monthly-draft";
import { savePerformanceReport } from "../performance-reports/save";
import { failReportGeneration } from "../report-capacity";
import type { Client } from "@/generated/prisma/client";
import { getRowDate } from "../nre/columns";
import { parseDate } from "../nre/dates";
import { localDate } from "./calendar";
import { buildScheduleNotice, NO_META_DELIVERY } from "./notice-email";
import {queueArchivedScheduledEmail} from "../report-archives/queue";
import {reportEmailCopy} from "../report-delivery/content";
import { randomUUID } from "node:crypto";
import { sameScheduleTiming, scheduleCreationId } from "./identity";
import {FROM_ADDRESS} from "../email";
import {
  applyScheduledWizardOptions,
  hasCompleteAutomationConfiguration,
} from "./wizard-options";
import {
  resolveClientUser,
  updateResolvedProviderUser,
} from "@/lib/client-provider-connections";
import { timezonesEquivalent } from "@/lib/timezone-equivalence";
import { normalizeCampaignName } from "../nre/objective";
import { createReportEngine } from "../nre/report-engine/report-engine-impl";
import { reconcileComparisonReportWithCsv } from "../nre/csv-report-reconciliation";
import { resolveReportCurrencySymbol } from "../nre/csv-currency";
import { CURRENCY_SYMBOLS } from "../nre/format";
import { scheduledReportType, scheduleReportLabel } from "./cadence";
import { buildScheduledTableDraft } from "./table-draft";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import {
  scheduleSettingsSchema,
  nextScheduledAt,
  localTimeToUtc,
  latestScheduledAt,
  periodForOccurrence,
  type ScheduleSettings,
} from "./calendar";
import { getSubscriptionStatus } from "../subscription";
import { schedulerHealth } from "./health";
import {
  ensureFreshMetaAccessToken,
  fetchMetaAdAccountMetadata,
} from "../meta-api";
import { decryptMetaToken, encryptMetaToken } from "../meta-token-storage";
import { fetchMetaReportCsv } from "../nre/meta-api-sync";
import { metaApiImportRange } from "../nre/meta-api-import-range";
import { collectReportReachDateRanges } from "../nre/resolve-meta-campaign-reach-for-wizard";
import {
  fetchMetaCampaignPeriodReachMaps,
  mergeMetaCampaignPeriodReachMaps,
} from "../nre/meta-api-sync/fetch-campaign-period-reach";
import { parseCsvText } from "../nre/parse-csv";
import { buildStandardReportForWizard } from "../nre/report-engine/build-standard-from-wizard";
import { verifyStandardWizardReportAgainstCsv } from "../nre/wizard-csv-verification";
import { createReportWithinCapacity } from "../report-capacity";
import { serializeReportGenerationJob } from "../nre/report-generation-job-payload";
import { dispatchReportGenerationJob } from "../nre/dispatch-report-generation-job";
import {
  loadWizardUploadSession,
  saveWizardUploadSession,
  hashUploadBuffer,
} from "../nre/wizard-upload-session";
import { queueEmail, deliverQueuedEmail } from "../email-delivery";
import { reportApprovalDigest } from "./approval";
export async function saveReportSchedule(
  clientId: string,
  userId: string,
  input: unknown,
  enabled: boolean,
  allowPendingService = false,
  expectedAccountId?: string,
  replacesScheduleId?: string,
  createOnly = false,
  creationRequestId?: string,
) {
  const settings = scheduleSettingsSchema.parse(input);
  if (settings.monthly) throw new ServiceError("Use the monthly draft setup for these sources.");
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: { user: true },
  });
  if (!client || client.userId !== userId)
    throw new ServiceError("Not found", 404);
  if (
    expectedAccountId &&
    client.metaAdAccountId?.replace(/^act_/, "") !==
      expectedAccountId.replace(/^act_/, "")
  )
    throw new ServiceError(
      "The connected Meta account changed. Sync again before scheduling.",
      409,
    );
  if (!client.metaAdAccountId)
    throw new ServiceError("Link the client's Meta ad account first.");
  if (!timezonesEquivalent(settings.timezone, client.timezone))
    throw new ServiceError("Use the client account timezone.");
  if (getSubscriptionStatus(client.user).isBlocked)
    throw new ServiceError("An active trial or subscription is required.", 403);
  if (enabled && !allowPendingService && !(await schedulerHealth()).healthy)
    throw new ServiceError(
      "Scheduled reporting is temporarily unavailable. Your automation has not been activated. Please try again later or contact support.",
      503,
    );
  const nextRunAt = nextScheduledAt(settings);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(734019)`;
    await tx.$queryRaw`SELECT "id" FROM "Client" WHERE "id" = ${clientId} AND "userId" = ${userId} FOR SHARE`;
    const current = await tx.client.findUnique({ where: { id: clientId } });
    if (
      !current ||
      current.userId !== userId ||
      current.metaAdAccountId !== client.metaAdAccountId ||
      current.currency !== client.currency ||
      current.timezone !== client.timezone
    )
      throw new ServiceError(
        "Client account settings changed. Reload the setup before scheduling.",
        409,
      );
    if (replacesScheduleId) {
      const previous = await tx.reportSchedule.findUnique({
        where: { id: replacesScheduleId },
      });
      if (!previous || previous.clientId !== clientId)
        throw new ServiceError("Schedule not found", 404);
      const previousSettings = scheduleSettingsSchema.parse(JSON.parse(previous.settingsJson));
      if (previousSettings.monthly) throw new ServiceError("Edit this schedule in Automate reports.",409);
      const timingUnchanged = sameScheduleTiming(previousSettings, settings);
      const savedSettings = timingUnchanged && !previousSettings.anchorDate
        ? { ...settings, cadence: previousSettings.cadence, intervalDays: previousSettings.intervalDays, anchorDate: undefined }
        : settings;
      if (creationRequestId && !timingUnchanged && settings.anchorDate !== previousSettings.anchorDate && settings.anchorDate && localTimeToUtc(settings.anchorDate, settings.time, settings.timezone) <= new Date())
        throw new ServiceError("Choose a first preparation date and time in the future.", 400);
      return tx.reportSchedule.update({
        where: { id: previous.id },
        data: {
          settingsJson: JSON.stringify(savedSettings),
          accountId: client.metaAdAccountId!,
          currency: client.currency,
          timezone: client.timezone,
          enabled,
          nextRunAt: timingUnchanged && (previous.enabled || !enabled) ? previous.nextRunAt : nextRunAt,
        },
      });
    }
    if (createOnly) {
      const id = scheduleCreationId(userId, clientId, creationRequestId ?? randomUUID());
      const existing = await tx.reportSchedule.findUnique({ where: { id } });
      if (existing) {
        if (existing.clientId !== clientId || existing.settingsJson !== JSON.stringify(settings))
          throw new ServiceError("This setup was already saved. Open Automate reports to edit it.", 409);
        return existing;
      }
      if (settings.anchorDate && localTimeToUtc(settings.anchorDate, settings.time, settings.timezone) <= new Date())
        throw new ServiceError("Choose a first preparation date and time in the future.", 400);
      return tx.reportSchedule.create({ data: {
        id, clientId,
        // Preserve legacy slots and their unique index; new schedules have
        // independent identities. settingsJson remains the timing authority.
        cadence: `schedule:${id}`,
        settingsJson: JSON.stringify(settings),
        accountId: client.metaAdAccountId!,
        currency: client.currency,
        timezone: client.timezone,
        enabled, nextRunAt,
      } });
    }
    return tx.reportSchedule.upsert({
      where: { clientId_cadence: { clientId, cadence: settings.cadence } },
      create: {
        clientId,
        cadence: settings.cadence,
        settingsJson: JSON.stringify(settings),
        accountId: client.metaAdAccountId!,
        currency: client.currency,
        timezone: client.timezone,
        enabled,
        nextRunAt,
      },
      update: {
        settingsJson: JSON.stringify(settings),
        accountId: client.metaAdAccountId!,
        currency: client.currency,
        timezone: client.timezone,
        enabled,
        nextRunAt,
      },
    });
  });
}
/** Activation requires a completed, owned sample and explicit wizard configuration. */
export async function saveAutomationSchedule(
  clientId: string,
  userId: string,
  input: unknown,
  sampleReportId: string,
) {
  const settings = scheduleSettingsSchema.parse(input);
  if (
    !["WEEKLY", "MONTHLY"].includes(settings.cadence) ||
    !hasCompleteAutomationConfiguration(settings)
  )
    throw new ServiceError(
      "Complete the campaigns, objectives and metrics steps before saving automation.",
    );
  const sample = await prisma.report.findFirst({
    where: {
      id: sampleReportId,
      clientId,
      client: { userId },
      status: "COMPLETE",
      platform: "META",
      filePath: { not: null },
      requiresApproval: true,
      reportType: settings.cadence as "WEEKLY" | "MONTHLY",
    },
    select: { id: true },
  });
  if (!sample)
    throw new ServiceError(
      "Generate and review a sample report for this automation first.",
      400,
    );
  return saveReportSchedule(clientId, userId, settings, true);
}
/** Freeze the reviewed API wizard configuration without generating an extra sample. */
export async function saveWizardSchedule(
  clientId: string,
  userId: string,
  input: unknown,
  uploadSessionId: string,
  replacesScheduleId?: string,
  creationRequestId?: string,
) {
  const settings = scheduleSettingsSchema.parse(input);
  if (!settings.reportType || !settings.anchorDate || (settings.cadence !== "MONTHLY" && !settings.intervalDays))
    throw new ServiceError("Choose a report type, first date and repetition before scheduling.",400);
  const client = await prisma.client.findFirst({
    where: { id: clientId, userId },
  });
  if (!client) throw new ServiceError("Not found", 404);
  const source = await loadWizardUploadSession(
    userId,
    clientId,
    uploadSessionId,
  );
  if (
    !source ||
    source.platform !== "META" ||
    !source.metaAdAccountId ||
    source.metaAdAccountId.replace(/^act_/, "") !==
      client.metaAdAccountId?.replace(/^act_/, "") ||
    source.reportSelection
  )
    throw new ServiceError(
      "Sync fresh Meta Ads API data for this client's connected account before scheduling.",
      400,
    );
  const tableOrComparison =
    settings.reportType === "COMPARISON" ||
    settings.reportType === "DAY_BREAKDOWN";
  if (
    !settings.campaignNames.length ||
    (!tableOrComparison && !hasCompleteAutomationConfiguration(settings)) ||
    (settings.reportType === "COMPARISON" &&
      !settings.wizardOptions?.comparisonMetricKeys?.length)
  )
    throw new ServiceError(
      "Review campaign objectives and metrics in the wizard before scheduling.",
      400,
    );
  if (
    tableOrComparison &&
    settings.campaignNames.some(
      (name) =>
        !settings.wizardOptions?.campaignObjectives?.[
          normalizeCampaignName(name)
        ],
    )
  )
    throw new ServiceError(
      "Confirm an objective for every selected campaign.",
      400,
    );
  if (
    settings.campaignNames.some(
      (name) => !source.rows.some((row) => row.campaign_name === name),
    )
  )
    throw new ServiceError(
      "A selected campaign is not in the synced API source. Sync again.",
      400,
    );
  if (
    !settings.intervalDays &&
    settings.cadence === "MONTHLY" &&
    settings.anchorDate &&
    Number(settings.anchorDate.slice(-2)) !== Math.min(settings.monthDay, new Date(Date.UTC(Number(settings.anchorDate.slice(0, 4)), Number(settings.anchorDate.slice(5, 7)), 0)).getUTCDate())
  )
    throw new ServiceError(
      "Choose a first date that matches the monthly preparation day.",
      400,
    );
  return saveReportSchedule(
    clientId,
    userId,
    settings,
    true,
    true,
    source.metaAdAccountId,
    replacesScheduleId,
    !replacesScheduleId,
    creationRequestId ?? randomUUID(),
  );
}
export async function createManualDraft(scheduleId: string, userId: string) {
  const schedule = await prisma.reportSchedule.findUnique({
    where: { id: scheduleId },
    include: { client: true },
  });
  if (!schedule || schedule.client.userId !== userId)
    throw new ServiceError("Not found", 404);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(734019)`;
    const pending = await tx.scheduledReportRun.count({
      where: {
        scheduleId,
        status: { in: ["PENDING", "PREPARING", "GENERATING"] },
      },
    });
    if (pending)
      throw new ServiceError(
        "A draft is already being prepared. Wait for it to finish.",
        429,
      );
    return tx.scheduledReportRun.create({
      data: {
        scheduleId,
        dueAt: new Date(),
        manual: true,
        settingsJson: JSON.stringify({
          settings: JSON.parse(schedule.settingsJson),
          accountId: schedule.accountId,
          currency: schedule.currency,
          timezone: schedule.timezone,
        }),
      },
    });
  });
}
export async function enqueueDueSchedules(now = new Date()) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(734019)`;
    const schedules = await tx.reportSchedule.findMany({
      where: { enabled: true, nextRunAt: { lte: now } },
      orderBy: { nextRunAt: "asc" },
      take: 10,
    });
    for (const schedule of schedules) {
      const settings = scheduleSettingsSchema.parse(
        JSON.parse(schedule.settingsJson),
      );
      // Resume only the newest due occurrence, even after years of downtime.
      const dueAt = latestScheduledAt(settings, schedule.nextRunAt, now);
      await tx.scheduledReportRun.upsert({
        where: { scheduleId_dueAt: { scheduleId: schedule.id, dueAt } },
        create: {
          scheduleId: schedule.id,
          dueAt,
          settingsJson: JSON.stringify({
            settings,
            accountId: schedule.accountId,
            currency: schedule.currency,
            timezone: schedule.timezone,
          }),
        },
        update: {},
      });
      await tx.reportSchedule.update({
        where: { id: schedule.id },
        data: { nextRunAt: nextScheduledAt(settings, now) },
      });
    }
    return schedules.length;
  });
}
async function notifyOwner(runId: string) {
  const run = await prisma.scheduledReportRun.findUnique({
    where: { id: runId },
    include: { schedule: { include: { client: { include: { user: true } } } } },
  });
  if (!run || !["READY", "FAILED"].includes(run.status)) return;
  const client = run.schedule.client;
  const key = `schedule-notice:${run.id}:${run.status}`;
  await queueEmail({
    key,
    kind: "SCHEDULE_NOTICE",
    userId: client.userId,
    payload: {
      to: [client.user.email],
      ...buildScheduleNotice({
        clientId: client.id,
        clientName: client.accountName,
        ready: run.status === "READY",
        error: run.error,
        settingsJson: run.settingsJson,
        dueAt: run.dueAt,
      }),
    },
  });
  await deliverQueuedEmail(key);
}
export async function processScheduledRun(runId: string) {
  const run = await prisma.scheduledReportRun.findUnique({
    where: { id: runId },
    include: {
      report: true,
      schedule: { include: { client: { include: { user: true } } } },
    },
  });
  if (
    !run ||
    !["PENDING", "PREPARING", "GENERATING", "READY", "FAILED"].includes(
      run.status,
    )
  )
    return;
  if (["READY", "FAILED"].includes(run.status)) {
    await notifyOwner(run.id);
    return;
  }
  if (run.report?.status === "COMPLETE") {
    await prisma.scheduledReportRun.updateMany({
      where: {
        id: run.id,
        status: { in: ["PENDING", "PREPARING", "GENERATING"] },
      },
      data: { status: "READY", leaseUntil: null, error: null },
    });
    await notifyOwner(run.id);
    return;
  }
  if (run.report?.status === "FAILED") {
    await prisma.scheduledReportRun.updateMany({
      where: {
        id: run.id,
        status: { in: ["PENDING", "PREPARING", "GENERATING"] },
      },
      data: {
        status: "FAILED",
        leaseUntil: null,
        error:
          "Report generation failed. Review the report status and prepare a new draft when ready.",
      },
    });
    await notifyOwner(run.id);
    return;
  }
  const now = new Date();
  const claimed = await prisma.scheduledReportRun.updateMany({
    where: {
      id: run.id,
      status: { in: ["PENDING", "PREPARING", "GENERATING"] },
      OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
    },
    data: {
      status: run.report ? "GENERATING" : "PREPARING",
      leaseUntil: new Date(now.getTime() + 20 * 60000),
      attempts: { increment: 1 },
    },
  });
  if (!claimed.count) return;
  let monthly = false;
  try {
    const client = run.schedule.client,
      user = await resolveClientUser(client.user, client);
    if (getSubscriptionStatus(user).isBlocked || !user.emailVerified)
      throw new ServiceError(
        "An active account with a verified email is required.",
      );
    const config = JSON.parse(run.settingsJson) as SourceConfig & {
      settings: ScheduleSettings;
    };
    const settings = scheduleSettingsSchema.parse(config.settings);
    monthly = !!settings.monthly;
    if (run.report) {
      // Inline PPTX generation has no queued wizard payload to redispatch.
      // Only a worker that obtained the expired 20-minute lease can reach here.
      if (monthly)
        await failReportGeneration(
          run.report.id,
          "Draft preparation was interrupted. Prepare a new draft.",
        );
      else await dispatchReportGenerationJob(run.report.id);
      await finishRun(run.id);
      return;
    }
    if (!run.manual && !run.schedule.enabled) {
      await prisma.scheduledReportRun.updateMany({
        where: {
          id: run.id,
          status: { in: ["PENDING", "PREPARING", "GENERATING"] },
        },
        data: {
          status: "SKIPPED",
          leaseUntil: null,
          error: "Schedule paused before preparation.",
        },
      });
      return;
    }
    if (settings.monthly) {
      const readyAt = dataReadyAt(settings, run.dueAt);
      if (readyAt > now) {
        await prisma.scheduledReportRun.updateMany({
          where: { id: run.id, status: "PREPARING" },
          data: {
            status: "PENDING",
            leaseUntil: readyAt,
            attempts: { decrement: 1 },
            error:
              "Waiting for the full reporting month to be available. Preparation will resume automatically.",
          },
        });
        return;
      }
      const recheck = async () => {
        const [latest, active] = await Promise.all([
          loadMonthlyClient(client.id, client.userId),
          prisma.scheduledReportRun.findFirst({
            where: {
              id: run.id,
              status: "PREPARING",
              schedule: {
                id: run.scheduleId,
                clientId: client.id,
                accountId: config.accountId,
                settingsJson: JSON.stringify(settings),
                ...(!run.manual ? { enabled: true } : {}),
              },
            },
            select: { id: true },
          }),
        ]);
        if (
          !active ||
          latest.accountName !== client.accountName ||
          latest.template !== client.template ||
          monthlyBinding(latest, settings) !== config.accountId
        )
          throw new ServiceError(
            "The schedule or its sources changed. Check the setup and prepare a new draft.",
            409,
          );
      };
      await recheck();
      const { data } = await prepareMonthlyData(
        { ...client, user },
        config,
        settings,
        run.dueAt,
        now,
        false,
      );
      await recheck();
      await savePerformanceReport(client.userId, client, data, {
        runId: run.id,
        recheck,
      });
      await finishRun(run.id);
      return;
    }
    if (
      client.metaAdAccountId !== config.accountId ||
      client.currency !== config.currency ||
      !timezonesEquivalent(client.timezone, config.timezone)
    )
      throw new ServiceError(
        "The client's linked account, currency or timezone changed. Review and save the schedule again.",
      );
    if (!user.metaAdsEnabled || !user.metaAccessToken)
      throw new ServiceError(
        "Reconnect Meta Ads before preparing scheduled drafts.",
      );
    const fresh = await ensureFreshMetaAccessToken({
      accessToken: decryptMetaToken(user.metaAccessToken),
      tokenExpiresAt: user.metaTokenExpiresAt,
    });
    if (fresh.refreshed)
      await updateResolvedProviderUser(
        {
          where: { id: user.id },
          data: {
            metaAccessToken: encryptMetaToken(fresh.accessToken),
            metaTokenExpiresAt: fresh.tokenExpiresAt,
          },
        },
        user,
      );
    const {
      parsed,
      source,
      type,
      period,
      comparisonData,
      standardData,
      tableData,
      verification,
    } = await verifyScheduledSource(client, config, settings, run, fresh);
    const latest = await prisma.reportSchedule.findUnique({
      where: { id: run.scheduleId },
      include: { client: true },
    });
    if (
      !latest ||
      (!run.manual && !latest.enabled) ||
      latest.client.metaAdAccountId !== config.accountId ||
      latest.client.currency !== config.currency ||
      !timezonesEquivalent(latest.client.timezone, config.timezone)
    )
      throw new ServiceError(
        "Schedule/account settings changed during preparation. Prepare a new draft after review.",
      );
    const sourceSessionId = await saveWizardUploadSession({
      userId: user.id,
      clientId: client.id,
      platform: "META",
      ...parsed,
      fileHash: hashUploadBuffer(Buffer.from(source.csvText)),
      metaAdAccountId: config.accountId,
      metaCampaignPeriodReach: source.campaignPeriodReachMaps,
    });
    await prisma.scheduledReportRun.updateMany({
      where: {
        id: run.id,
        status: { in: ["PENDING", "PREPARING", "GENERATING"] },
      },
      data: { sourceSessionId, verificationJson: JSON.stringify(verification) },
    });
    const reportId = `scheduled_${run.id}`;
    // Approval authorizes the reviewed delivery. Only explicit sharing
    // should publish the editable browser report.
    const shareToken = null;
    let report = await prisma.report.findUnique({ where: { id: reportId } });
    if (!report)
      report = await createReportWithinCapacity(user.id, {
        ...(settings.wizardOptions?.reportDesign
          ? { design: settings.wizardOptions.reportDesign }
          : {}),
        data: {
          id: reportId,
          clientId: client.id,
          status: "GENERATING",
          platform: "META",
          reportType: type,
          weekStart: period.startIso,
          weekEnd: period.endIso,
          fileName: `Meta Ads ${scheduleReportLabel(settings).toLowerCase()} report - ${period.startIso} to ${period.endIso}.pptx`,
          displayName: `${scheduleReportLabel(settings)} — ${period.startIso}–${period.endIso}`,
          shareToken,
          requiresApproval: true,
          scheduleRunId: run.id,
          jobPayload: serializeReportGenerationJob(
            comparisonData
              ? {
                  version: 1,
                  kind: "COMPARISON",
                  userId: user.id,
                  clientId: client.id,
                  platform: "META",
                  comparisonData,
                  reportTitle: "Comparison Performance Report",
                }
              : tableData
                ? {
                    version: 1,
                    kind: "DAY_BREAKDOWN",
                    userId: user.id,
                    clientId: client.id,
                    platform: "META",
                    dayBreakdownData: tableData,
                    shareToken,
                    reportTitle: `${scheduleReportLabel(settings)} Performance Report`,
                  }
                : {
                    version: 1,
                    kind: "STANDARD",
                    userId: user.id,
                    clientId: client.id,
                    platform: "META",
                    reportData: standardData!,
                  },
          ),
        },
      });
    if (report.clientId !== client.id || report.scheduleRunId !== run.id)
      throw new ServiceError("Draft ownership could not be verified.");
    await prisma.scheduledReportRun.updateMany({
      where: {
        id: run.id,
        status: { in: ["PENDING", "PREPARING", "GENERATING"] },
      },
      data: { status: "GENERATING", error: null },
    });
    await dispatchReportGenerationJob(report.id);
    await finishRun(run.id);
  } catch (error) {
    const message =
      error instanceof ServiceError
        ? error.message
        : monthly
          ? "Monthly draft preparation failed. Check the selected sources and prepare a new draft."
          : "Draft preparation failed. Check the Meta connection and prepare a new draft.";
    const retry =
      error instanceof ServiceError &&
      [429, 502, 503].includes(error.status) &&
      run.attempts < 2;
    await prisma.scheduledReportRun.updateMany({
      where: {
        id: run.id,
        status: { in: ["PENDING", "PREPARING", "GENERATING"] },
      },
      data: {
        status: retry ? "PENDING" : "FAILED",
        leaseUntil: retry ? new Date(Date.now() + 5 * 60000) : null,
        error: message,
      },
    });
    if (!retry) await notifyOwner(run.id);
  }
}
async function finishRun(runId: string) {
  const run = await prisma.scheduledReportRun.findUnique({
    where: { id: runId },
    include: { report: true },
  });
  if (run?.report?.status === "COMPLETE") {
    await prisma.scheduledReportRun.updateMany({
      where: {
        id: runId,
        status: { in: ["PENDING", "PREPARING", "GENERATING"] },
      },
      data: { status: "READY", leaseUntil: null, error: null },
    });
    await notifyOwner(runId);
  } else if (run?.report?.status === "FAILED") {
    await prisma.scheduledReportRun.updateMany({
      where: {
        id: runId,
        status: { in: ["PENDING", "PREPARING", "GENERATING"] },
      },
      data: {
        status: "FAILED",
        leaseUntil: null,
        error:
          "Report generation failed. Prepare a new draft after reviewing the account.",
      },
    });
    await notifyOwner(runId);
  } else
    await prisma.scheduledReportRun.updateMany({
      where: {
        id: runId,
        status: { in: ["PENDING", "PREPARING", "GENERATING"] },
      },
      data: { leaseUntil: new Date(Date.now() + 5 * 60000) },
    });
}
export async function approveScheduledDraft(
  runId: string,
  userId: string,
  digest: string,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(734020)`;
    const run = await tx.scheduledReportRun.findUnique({
      where: { id: runId },
      include: { report: true, schedule: { include: { client: true } } },
    });
    if (!run || run.schedule.client.userId !== userId)
      throw new ServiceError("Not found", 404);
    if (
      !run.report ||
      run.report.status !== "COMPLETE" ||
      !["READY", "APPROVED"].includes(run.status)
    )
      throw new ServiceError("This draft is not ready for approval.", 409);
    if (reportApprovalDigest(run.report) !== digest)
      throw new ServiceError(
        "The report changed. Reload and review it before approving.",
        409,
      );
    const saved = await tx.report.updateMany({
      where: {
        id: run.report.id,
        summaryJson: run.report.summaryJson,
        filePath: run.report.filePath,
      },
      data: { approvedAt: new Date() },
    });
    if (!saved.count)
      throw new ServiceError(
        "The report changed during approval. Review it again.",
        409,
      );
    return tx.scheduledReportRun.update({
      where: { id: run.id },
      data: {
        status: "APPROVED",
        approvalDigest: digest,
        approvedById: userId,
        approvedAt: new Date(),
        error: null,
      },
    });
  });
}
export async function sendApprovedDraft(runId: string, userId: string) {
  const run = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(734020)`;
    const current = await tx.scheduledReportRun.findUnique({
      where: { id: runId },
      include: { report: true, schedule: { include: { client: true } } },
    });
    if (!current || current.schedule.client.userId !== userId)
      throw new ServiceError("Not found", 404);
    if (current.status === "SENT") return current;
    if (
      !current.report?.approvedAt ||
      current.report.status !== "COMPLETE" ||
      reportApprovalDigest(current.report) !== current.approvalDigest ||
      !["APPROVED", "SENDING"].includes(current.status)
    )
      throw new ServiceError(
        "Review and approve the current report before sending.",
        409,
      );
    await tx.scheduledReportRun.update({
      where: { id: runId },
      data: { status: "SENDING" },
    });
    return current;
  });
  if (run.status === "SENT") return { accepted: true, alreadyAccepted: true };
  return retryScheduledDelivery(runId);
}
export async function retryScheduledDelivery(runId: string) {
  const run = await prisma.scheduledReportRun.findUnique({
    where: { id: runId },
    include: { report: true, schedule: { include: { client: { include: { user: true } } } } },
  });
  if (!run || run.status !== "SENDING") return { accepted: false };
  if (
    !run.report?.approvedAt ||
    reportApprovalDigest(run.report) !== run.approvalDigest
  ) {
    await prisma.scheduledReportRun.update({
      where: { id: runId },
      data: {
        status: "REVIEW",
        error:
          "The approved version changed. Contact support to verify delivery before retrying.",
      },
    });
    return { accepted: false };
  }
  const settings = scheduleSettingsSchema.parse(
    JSON.parse(run.settingsJson).settings,
  );
  const key = `scheduled-client:${run.id}`;
  await queueArchivedScheduledEmail({key,userId:run.schedule.client.userId,reportId:run.report.id,digest:run.approvalDigest!,scheduleId:run.scheduleId,payload:token=>({
    to:settings.recipients,
    ...(run.schedule.client.user?.emailVerified?{replyTo:run.schedule.client.user.email}:{}),
    ...reportEmailCopy({...run.report!,shareToken:`a/${token}`},run.schedule.client.user??{email:FROM_ADDRESS},run.schedule.client.accountName,undefined,true),
  })});
  const result = await deliverQueuedEmail(key);
  const delivery = await prisma.emailDelivery.findUnique({
    where: { key },
    select: { status: true, acceptedAt: true },
  });
  if (result.accepted) {
    // Task completion is committed exactly once with provider acceptance in email-delivery.
    await prisma.scheduledReportRun.update({
      where: { id: runId },
      data: {
        status: "SENT",
        deliveredAt: delivery?.acceptedAt ?? new Date(),
        error: null,
      },
    });
  } else if (result.cancelled || delivery?.status === "REVIEW")
    await prisma.scheduledReportRun.update({
      where: { id: runId },
      data: {
        status: "REVIEW",
        error:
          "Delivery needs review. Contact support to verify provider acceptance before sending another copy.",
      },
    });
  else if (!result.busy)
    await prisma.scheduledReportRun.update({
      where: { id: runId },
      data: {
        error:
          "Email delivery is not confirmed. The same queued message will be retried safely.",
      },
    });
  return result;
}
export async function skipScheduledDraft(runId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(734020)`;
    const run = await tx.scheduledReportRun.findUnique({
      where: { id: runId },
      include: { report: true, schedule: { include: { client: true } } },
    });
    if (!run || run.schedule.client.userId !== userId)
      throw new ServiceError("Not found", 404);
    if (["SENDING", "SENT", "REVIEW"].includes(run.status))
      throw new ServiceError(
        "Delivery cannot be safely cancelled here. Verify its status before taking further action.",
        409,
      );
    if (run.report)
      await tx.report.update({
        where: { id: run.report.id },
        data: { approvedAt: null },
      });
    return tx.scheduledReportRun.update({
      where: { id: runId },
      data: {
        status: "SKIPPED",
        leaseUntil: null,
        error: "Skipped by agency owner.",
      },
    });
  });
}

type SourceConfig = {accountId:string;currency:string;timezone:string};
/** Shared by the worker and a read-only test. All durable report, mail and
 * scheduling operations stay in processScheduledRun, after verification. */
async function verifyScheduledSource(
  client: Client, config:SourceConfig, settings:ScheduleSettings, run:{dueAt:Date}, fresh:{accessToken:string},
) {
    const account = await fetchMetaAdAccountMetadata(
      fresh.accessToken,
      config.accountId,
    );
    if (
      account.currency !== config.currency ||
      !timezonesEquivalent(account.timezone_name, config.timezone)
    )
      throw new ServiceError(
        "Meta account currency/timezone no longer matches the schedule.",
      );
    const period = periodForOccurrence(settings, run.dueAt),
      type = settings.reportType ?? scheduledReportType(settings.cadence);
    const comparisonDays =
      Math.round(
        (Date.parse(period.endIso) - Date.parse(period.startIso)) / 86400000,
      ) + 1;
    const periodB = {
      startIso: new Date(
        Date.parse(period.startIso) - comparisonDays * 86400000,
      )
        .toISOString()
        .slice(0, 10),
      endIso: new Date(Date.parse(period.startIso) - 86400000)
        .toISOString()
        .slice(0, 10),
    };
    const dateSelection = {
      mode: "custom" as const,
      customStart: period.startIso,
      customEnd: period.endIso,
    };
    const range = metaApiImportRange(
      {
        reportType: type,
        comparisonPeriodA: type === "COMPARISON" ? period : undefined,
        comparisonPeriodB: type === "COMPARISON" ? periodB : undefined,
        dateSelection,
        includePreviousMonthComparison: settings.includePreviousMonthComparison,
      },
      run.dueAt,
      settings.timezone,
    );
    const source = await fetchMetaReportCsv({
      accessToken: fresh.accessToken,
      adAccountId: config.accountId,
      timezone: config.timezone,
      currency: config.currency,
      ...range,
      requireDirectResultEvidence: true,
      now: run.dueAt,
    });
    if (!source.rowCount)
      throw new ServiceError(NO_META_DELIVERY);
    const parsed = parseCsvText(source.csvText);
    if (type !== "DAY_BREAKDOWN") {
      // Persist the same unique reach windows used by the report, anchored to its occurrence.
      const reachMaps = await fetchMetaCampaignPeriodReachMaps({
        accessToken: fresh.accessToken,
        adAccountId: config.accountId,
        ranges: collectReportReachDateRanges({
          mtdDailyRows: parsed.rows,
          timezone: config.timezone,
          dateSelection,
          now: run.dueAt,
        }),
      });
      source.campaignPeriodReachMaps = mergeMetaCampaignPeriodReachMaps(
        reachMaps,
        source.campaignPeriodReachMaps,
      )!;
    }
    if (
      settings.campaignNames.length &&
      settings.campaignNames.some(
        (name) => !parsed.rows.some((row) => row.campaign_name === name),
      )
    )
      throw new ServiceError(
        "A selected campaign is missing from the fresh source. Review the schedule's campaign scope.",
      );
    const form = new FormData();
    form.set("reportType", JSON.stringify(type));
    form.set("dateSelection", JSON.stringify(dateSelection));
    form.set(
      "includePreviousMonthComparison",
      String(settings.includePreviousMonthComparison),
    );
    form.set("showBudgetPacingOnCover", String(settings.showBudget));
    applyScheduledWizardOptions(form, settings.wizardOptions);
    if (settings.campaignNames.length)
      form.set("selectedCampaigns", JSON.stringify(settings.campaignNames));
    let comparisonData:
      | import("../nre/report-data").ComparisonReportData
      | undefined;
    let standardData: import("../nre/report-data").ReportData | undefined;
    let tableData:
      | import("../nre/day-breakdown-report-data").DayBreakdownReportData
      | undefined;
    let verification: ReturnType<typeof verifyStandardWizardReportAgainstCsv>;
    if (type === "DAY_BREAKDOWN") {
      const result = buildScheduledTableDraft({
        accountName: client.accountName,
        currency: config.currency,
        rows: parsed.rows,
        headers: parsed.headers,
        period,
        settings,
        dueAt: run.dueAt,
      });
      tableData = result.data;
      verification = result.verification;
    } else if (type === "COMPARISON") {
      const currencySymbol = resolveReportCurrencySymbol(
        parsed.headers,
        parsed.rows,
        CURRENCY_SYMBOLS[config.currency as keyof typeof CURRENCY_SYMBOLS] ??
          config.currency,
      );
      comparisonData = createReportEngine("META").buildComparison({
        now: run.dueAt,
        accountName: client.accountName,
        currencySymbol,
        timezone: settings.timezone,
        mtdDailyRows: parsed.rows,
        selectedCampaigns: settings.campaignNames,
        periodA: period,
        periodB,
        platform: "META",
        campaignObjectives: settings.wizardOptions?.campaignObjectives,
        csvHeaders: parsed.headers,
        comparisonMetricKeys: settings.wizardOptions?.comparisonMetricKeys,
      });
      verification = reconcileComparisonReportWithCsv({
        report: comparisonData,
        mtdDailyRows: parsed.rows,
        selectedCampaigns: settings.campaignNames,
        periodA: period,
        periodB,
        currencySymbol,
        platform: "META",
        campaignObjectives: settings.wizardOptions?.campaignObjectives,
      });
      if (verification.status !== "ok")
        throw new ServiceError(
          "Source verification did not pass. Review this comparison before preparing another draft.",
        );
    } else {
      const standard = await buildStandardReportForWizard({
        client,
        platform: "META",
        mtdParsed: parsed,
        formData: form,
        now: run.dueAt,
        metaAdAccountIdFromSession: config.accountId,
        metaCampaignPeriodReachFromSession: source.campaignPeriodReachMaps,
      });
      if ("error" in standard) throw new ServiceError(standard.error);
      verification = verifyStandardWizardReportAgainstCsv({
        client,
        mtdRows: parsed.rows,
        report: standard.data,
        reportType: type,
        formData: form,
        platform: "META",
        now: run.dueAt,
      });
      if (verification.status !== "ok")
        throw new ServiceError(
          "Source verification did not pass. Review this report manually before preparing another draft.",
        );
      standardData = standard.data;
    }
    return {parsed,source,type,period,comparisonData,standardData,tableData,verification};
}

async function prepareMonthlyData(
  client: MonthlyContext,
  config: SourceConfig,
  settings: ScheduleSettings,
  dueAt: Date,
  now: Date,
  readOnly: boolean,
) {
  return monthlyDraftData(
    client,
    { settings, dueAt, accountId: config.accountId },
    async () => {
      const { user } = client;
      if (
        !user.metaAccessToken ||
        !settings.monthly?.metaAdAccountId ||
        config.currency !== client.currency ||
        (readOnly && user.metaTokenExpiresAt && user.metaTokenExpiresAt <= now)
      )
        throw new ServiceError(
          "Check the Meta Ads connection and currency before continuing.",
          409,
        );
      const accessToken = decryptMetaToken(user.metaAccessToken);
      const fresh = readOnly
        ? { accessToken, refreshed: false as const }
        : await ensureFreshMetaAccessToken({
            accessToken,
            tokenExpiresAt: user.metaTokenExpiresAt,
          });
      if (fresh.refreshed)
        await updateResolvedProviderUser(
          {
            where: { id: user.id },
            data: {
              metaAccessToken: encryptMetaToken(fresh.accessToken),
              metaTokenExpiresAt: fresh.tokenExpiresAt,
            },
          },
          user,
        );
      const { standardData } = await verifyScheduledSource(
        client,
        {
          accountId: settings.monthly.metaAdAccountId,
          currency: client.currency,
          timezone: client.timezone,
        },
        settings,
        { dueAt },
        fresh,
      );
      if (
        !standardData ||
        standardData.isPaused ||
        !standardData.mtdRow.hasData
      )
        throw new ServiceError(NO_META_DELIVERY);
      const { platform, reportType, isPaused, mtdRow } = standardData;
      return { version: 1, platform, reportType, isPaused, mtdRow };
    },
    now,
  );
}

export async function testScheduleSource(
  userId: string,
  clientId: string,
  id: string,
  asOf?: string,
  now = new Date(),
) {
  const schedule = await prisma.reportSchedule.findFirst({
    where: { id, clientId, client: { userId } },
    include: { client: { include: { user: true } } },
  });
  if (!schedule) throw new ServiceError("Schedule not found.", 404);
  const { client } = schedule;
  const user = await resolveClientUser(client.user, client);
  if (!user.emailVerified || getSubscriptionStatus(user).isBlocked)
    throw new ServiceError(
      "An active account with a verified email is required.",
      403,
    );
  const settings = scheduleSettingsSchema.parse(
    JSON.parse(schedule.settingsJson),
  );
  if (!settings.monthly) {
    if (
      !client.metaAdAccountId ||
      client.metaAdAccountId !== schedule.accountId ||
      client.currency !== schedule.currency ||
      !timezonesEquivalent(client.timezone, schedule.timezone) ||
      !timezonesEquivalent(settings.timezone, schedule.timezone)
    )
      throw new ServiceError(
        "Check the linked Meta account, currency and time zone before testing.",
        409,
      );
  }
  const today = localDate(now, schedule.timezone);
  if (
    asOf &&
    (asOf > today || Date.parse(today) - Date.parse(asOf) > 365 * 86400000)
  )
    throw new ServiceError(
      "Choose a run date within the last year, up to today.",
    );
  const dueAt = asOf
    ? localTimeToUtc(asOf, settings.time, settings.timezone)
    : now;
  if (settings.monthly) {
    const { period, parts } = await prepareMonthlyData(
      { ...client, user },
      schedule,
      settings,
      dueAt,
      now,
      true,
    );
    return {
      period,
      sources: parts.map((p) => ({
        label: p.name,
        zone: p.zone,
        metrics: p.metrics.length,
      })),
      checkedAt: now.toISOString(),
    };
  }
  if (
    !user.metaAdsEnabled ||
    !user.metaAccessToken ||
    (user.metaTokenExpiresAt && user.metaTokenExpiresAt <= now)
  )
    throw new ServiceError("Reconnect Meta Ads and test again.", 409);
  const { period, parsed, standardData } = await verifyScheduledSource(
    client,
    schedule,
    settings,
    { dueAt },
    {
      accessToken: decryptMetaToken(user.metaAccessToken),
    },
  );
  const rows = parsed.rows.filter((row) => {
    const date = parseDate(getRowDate(row));
    if (
      !date ||
      !row.campaign_name ||
      (settings.campaignNames.length &&
        !settings.campaignNames.includes(row.campaign_name))
    )
      return false;
    const iso = new Date(Date.UTC(date.year, date.month - 1, date.day))
      .toISOString()
      .slice(0, 10);
    return iso >= period.startIso && iso <= period.endIso;
  });
  if (!rows.length) throw new ServiceError(NO_META_DELIVERY);
  const campaigns = Array.from(new Set(rows.map((r) => r.campaign_name!)));
  if (settings.campaignNames.some((name) => !campaigns.includes(name)))
    throw new ServiceError(
      "Some selected campaigns have no delivery in this period. Review the campaign selection or test another date.",
    );
  const metrics =
    standardData?.campaignSlides.flatMap((s) =>
      s.dynamicMetrics.filter((m) => !!m),
    ) ?? [];
  const missing = metrics.filter(
    (m) => !m?.value || /^(?:—|-|n\/a|unavailable)$/i.test(m.value),
  );
  return {
    period,
    account: schedule.accountId.slice(-4),
    currency: schedule.currency,
    timezone: schedule.timezone,
    campaigns,
    rows: rows.length,
    checkedAt: now.toISOString(),
    metrics: [...new Set(metrics.map((m) => m.label))],
    missing: [...new Set(missing.map((m) => m.label))],
  };
}
