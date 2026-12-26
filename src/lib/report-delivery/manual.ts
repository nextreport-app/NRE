import { ensureArchiveRow } from "../report-archives/service";
import { deliveryProfileView } from "../client-delivery-profile/service";
import {
  deliveryAddress,
  normalizeRecipientGroups,
} from "../client-delivery-profile/model";
import { matchesReportingRoutine } from "../report-reminders/completion-matching";
import { matchingRoutineSchedules } from "../reporting-desk/workflow";
import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import { reportApprovalDigest } from "../report-schedules/approval";
import { reportDeliverySummary } from "../report-delivery-summary";
import { reportEmailCopy } from "./content";
import { deliverQueuedEmail } from "../email-delivery";
import { getSubscriptionStatus } from "../subscription";
export function needsAttachmentCheck(raw: string | null) {
  if (!raw) return false;
  try {
    const data = JSON.parse(raw);
    return !!data?.publishedAt && data.publishedAt !== data.pptxSyncedAt;
  } catch { return true; }
}
const address = deliveryAddress;
export const manualReportEmailSchema = z
  .object({
    to: z
      .union([address, z.array(address).min(1).max(5)])
      .transform((value) => (typeof value === "string" ? [value] : value)),
    cc: z.array(address).max(5).default([]),
    bcc: z.array(address).max(5).default([]),
    subject: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .refine((value) => !/[\r\n]/.test(value), "Keep the subject on one line.")
      .optional(),
    message: z.string().trim().max(2000).default(""),
    attachPptx: z.boolean().default(false),
    reviewedLegacyFile: z.boolean().optional(),
    routineId: z.string().min(1).max(100).optional(),
    requestId: z
      .string()
      .regex(
        /^(?:[a-f0-9]{64}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/,
      )
      .optional(),
    expectedDigest: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict()
  .transform((body) => normalizeRecipientGroups(body))
  .refine(
    (body) => body.to.length + body.cc.length + body.bcc.length <= 5,
    "Choose up to five recipients across To, CC and BCC.",
  );
export type ManualReportEmailInput = z.infer<typeof manualReportEmailSchema>;
function samePreparedSend(
  serialized: string,
  input: ManualReportEmailInput,
  reportId: string,
  clientId: string,
  digest: string,
) {
  try {
    const payload = JSON.parse(serialized),
      context = payload.reportContext;
    return (
      context?.reportId === reportId &&
      context.clientId === clientId &&
      context.digest === digest &&
      context.attachPptx === input.attachPptx &&
      (context.routineId ?? null) === (input.routineId ?? null) &&
      (context.message ?? "") === input.message &&
      JSON.stringify(payload.to) === JSON.stringify(input.to) &&
      JSON.stringify(payload.cc ?? []) === JSON.stringify(input.cc) &&
      JSON.stringify(payload.bcc ?? []) === JSON.stringify(input.bcc) &&
      (!input.subject || payload.subject === input.subject)
    );
  } catch {
    return false;
  }
}

export async function reportEmailPreview(reportId: string, userId: string) {
  const report = await prisma.report.findFirst({
    where: { id: reportId, client: { userId } },
    include: {
      client: {
        include: {
          deliveryProfile: true,
          user: {
            select: {
              id: true,
              email: true,
              name: true,
              emailVerified: true,
              planId: true,
              trialEndsAt: true,
              paidThrough: true,
              agencyName: true,
              reportBrandingMode: true,
            },
          },
        },
      },
    },
  });
  if (!report) throw new ServiceError("Not found", 404);
  if (report.requiresApproval)
    throw new ServiceError(
      "Approve and send this draft from scheduled reports.",
      409,
    );
  if (report.status !== "COMPLETE" || !report.filePath || (!report.shareToken && !report.summaryJson))
    throw new ServiceError("This report is not ready to send.", 409);
  const user = report.client.user;
  const pendingRow = await prisma.emailDelivery.findFirst({
    where: {
      userId,
      kind: "REPORT_MANUAL",
      key: { startsWith: `report-manual:${reportId}:` },
      status: { in: ["PENDING", "SENDING", "REVIEW"] },
    },
    orderBy: { createdAt: "desc" },
    select: { key: true, status: true, payloadJson: true },
  });
  let pending: null | {
    status: string;
    requestId: string;
    settings: ManualReportEmailInput;
  } = null;
  if (pendingRow) {
    try {
      const payload = JSON.parse(pendingRow.payloadJson);
      const parsed = manualReportEmailSchema.safeParse({
        to: payload.to,
        cc: payload.cc ?? [],
        bcc: payload.bcc ?? [],
        subject: payload.subject,
        message: payload.reportContext?.message ?? "",
        attachPptx: payload.reportContext?.attachPptx ?? false,
        ...(payload.reportContext?.routineId
          ? { routineId: payload.reportContext.routineId }
          : {}),
        expectedDigest: payload.reportContext?.digest,
        requestId: pendingRow.key.slice(`report-manual:${reportId}:`.length),
      });
      if (parsed.success && payload.reportContext?.reportId === reportId)
        pending = {
          status: pendingRow.status,
          requestId: parsed.data.requestId!,
          settings: parsed.data,
        };
    } catch {}
  }

  const profile = deliveryProfileView(report.client.deliveryProfile);
  let recipients: { to: string[]; cc: string[]; bcc: string[] } = profile
    ? {
        to: profile.settings.to,
        cc: profile.settings.cc,
        bcc: profile.settings.bcc,
      }
    : { to: [], cc: [], bcc: [] };
  if (!profile) {
    const last = await prisma.emailDelivery.findMany({
      where: {
        userId,
        kind: "REPORT_MANUAL",
        status: "ACCEPTED",
        payloadJson: {
          contains: `\"clientId\":${JSON.stringify(report.clientId)}`,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { payloadJson: true },
    });
    for (const event of last) {
      try {
        const payload = JSON.parse(event.payloadJson);
        if (payload.reportContext?.clientId !== report.clientId) continue;
        const parsed = manualReportEmailSchema.safeParse({
          to: payload.to,
          cc: payload.cc ?? [],
          bcc: payload.bcc ?? [],
        });
        if (parsed.success) {
          recipients = {
            to: parsed.data.to,
            cc: parsed.data.cc,
            bcc: parsed.data.bcc,
          };
          break;
        }
      } catch {}
    }
    if (!recipients.to.length) {
      const schedules = await prisma.reportSchedule.findMany({
        where: { clientId: report.clientId, client: { userId }, enabled: true },
        select: {
          clientId: true,
          enabled: true,
          cadence: true,
          settingsJson: true,
        },
      });
      const candidates = matchingRoutineSchedules(
        report.clientId,
        { reportPlatform: report.platform, reportType: report.reportType },
        schedules,
      );
      const recipientSets = candidates.flatMap((candidate) => {
        try {
          const value = manualReportEmailSchema.safeParse({
            to: JSON.parse(candidate.settingsJson).recipients,
          });
          return value.success ? [value.data.to] : [];
        } catch {
          return [];
        }
      });
      if (
        recipientSets.length &&
        recipientSets.every(
          (set) => JSON.stringify(set) === JSON.stringify(recipientSets[0]),
        )
      )
        recipients.to = recipientSets[0];
    }
  }
  return {
    report,
    user,
    recipients,
    deliveryDefaults: {
      message: profile?.settings.message ?? "",
      attachPptx: profile?.settings.attachPptx ?? true,
      source: profile ? "CLIENT_PROFILE" : "SUGGESTED",
    },
    pending,
    digest: reportApprovalDigest(report),
    summary: reportDeliverySummary(report),
  };
}
export async function sendManualReport(
  reportId: string,
  userId: string,
  input: ManualReportEmailInput,
) {
  const { report, user, digest } = await reportEmailPreview(reportId, userId);
  if (!user.emailVerified)
    throw new ServiceError(
      "Verify your account email before sending client reports.",
      403,
    );
  if (getSubscriptionStatus(user).isBlocked)
    throw new ServiceError("An active trial or subscription is required.", 403);
  if (input.expectedDigest && input.expectedDigest !== digest)
    throw new ServiceError(
      "This report changed. Review the current version before sending.",
      409,
    );
  if (input.attachPptx && needsAttachmentCheck(report.summaryJson) &&
      (!input.reviewedLegacyFile || input.expectedDigest !== digest))
    throw new ServiceError("Review the older PowerPoint before attaching it, or send only the browser link.", 409);
  if (input.attachPptx && !report.filePath)
    throw new ServiceError(
      "A PowerPoint attachment is not available for this report.",
      409,
    );
  const selectedRoutine = input.routineId
    ? await prisma.reportingRoutine.findFirst({
        where: {
          id: input.routineId,
          clientId: report.clientId,
          client: { userId },
        },
      })
    : null;
  const copy = reportEmailCopy(
    report,
    user,
    report.client.accountName,
    input.message,
    input.attachPptx,
  );
  const payload = {
    to: input.to,
    ...(input.cc.length ? { cc: input.cc } : {}),
    ...(input.bcc.length ? { bcc: input.bcc } : {}),
    replyTo: user.email,
    subject: input.subject ?? copy.subject,
    text: copy.text,
    html: copy.html,
    reportContext: {
      reportId,
      clientId: report.clientId,
      digest,
      attachPptx: input.attachPptx,
      message: input.message,
      ...(selectedRoutine
        ? {
            routineId: selectedRoutine.id,
            routineCycleToken: selectedRoutine.cycleToken,
          }
        : {}),
    },
  };
  const serialized = JSON.stringify(payload);
  const intentIdentity = selectedRoutine
    ? JSON.stringify({
        ...payload,
        reportContext: {
          ...payload.reportContext,
          routineCycleToken: undefined,
        },
      })
    : serialized;
  const key = `report-manual:${reportId}:${input.requestId ?? createHash("sha256").update(intentIdentity).digest("hex")}`;
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Report" WHERE "id" = ${reportId} FOR UPDATE`;
    const current = await tx.report.findFirst({
      where: { id: reportId, client: { userId } },
    });
    if (
      !current ||
      current.requiresApproval ||
      current.status !== "COMPLETE" ||
      reportApprovalDigest(current) !== digest
    )
      throw new ServiceError(
        "This report changed. Review it again before sending.",
        409,
      );
    const existing = await tx.emailDelivery.findUnique({ where: { key } });
    if (existing) {
      if (
        existing.userId !== userId ||
        !samePreparedSend(
          existing.payloadJson,
          input,
          reportId,
          report.clientId,
          digest,
        )
      )
        throw new ServiceError(
          "This send request already has different settings. Reload before preparing another email.",
          409,
        );
      return;
    }
    if (
      input.routineId &&
      (!selectedRoutine?.enabled ||
        !matchesReportingRoutine(selectedRoutine, {
          platform: report.platform,
          reportType: report.reportType,
        }))
    )
      throw new ServiceError(
        "Choose an active routine matching this report’s source and format.",
        409,
      );
    if (
      selectedRoutine &&
      !(await tx.reportingRoutine.findFirst({
        where: {
          id: selectedRoutine.id,
          clientId: report.clientId,
          enabled: true,
          cycleToken: selectedRoutine.cycleToken,
        },
      }))
    )
      throw new ServiceError(
        "The selected routine changed. Reload before sending.",
        409,
      );
    if (
      await tx.emailDelivery.findFirst({
        where: {
          userId,
          kind: "REPORT_MANUAL",
          key: { startsWith: `report-manual:${reportId}:` },
          status: { in: ["PENDING", "SENDING", "REVIEW"] },
        },
      })
    )
      throw new ServiceError(
        "An email for this report is already pending. Reload to continue that send instead of creating another.",
        409,
      );
    const intents = await tx.emailDelivery.count({
      where: {
        userId,
        kind: "REPORT_MANUAL",
        key: { startsWith: `report-manual:${reportId}:` },
        status: { not: "CANCELLED" },
      },
    });
    if (current.emailsSent >= 10 || intents >= 10)
      throw new ServiceError(
        "This report has reached its ten-email limit. Retry an existing send instead.",
        429,
      );
    const archive = await ensureArchiveRow(tx, reportId, userId, digest);
    const archivedCopy = reportEmailCopy(
      { ...report, shareToken: `a/${archive.publicToken}` },
      user,
      report.client.accountName,
      input.message,
      input.attachPptx,
    );
    const archivedPayload = {
      ...payload,
      text: archivedCopy.text,
      html: archivedCopy.html,
      archiveToken: archive.publicToken,
    };
    await tx.emailDelivery.create({
      data: {
        archiveId: archive.id,
        key,
        kind: "REPORT_MANUAL",
        userId,
        payloadJson: JSON.stringify(archivedPayload),
      },
    });
  });
  const result = await deliverQueuedEmail(key);
  if (result.cancelled)
    throw new ServiceError(
      result.error ??
        "This report or account changed. Review the report before preparing another send.",
      409,
    );
  return { key, ...result };
}

export async function cancelManualReportEmail(
  reportId: string,
  userId: string,
  requestId: string,
) {
  const key = `report-manual:${reportId}:${requestId}`;
  const changed = await prisma.emailDelivery.updateMany({
    where: { key, userId, kind: "REPORT_MANUAL", status: "PENDING" },
    data: { status: "CANCELLED", leaseUntil: null },
  });
  if (!changed.count)
    throw new ServiceError(
      "Only a queued email that is not currently sending can be cancelled. Reload its status.",
      409,
    );
  return { cancelled: true };
}
