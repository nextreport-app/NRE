import { dashboardWindow, matchesDashboardPeriod } from "../reporting-desk/workflow";
import { recordNamedRoutineSent } from "../reporting-routines/service";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { ServiceError } from "../service-error";
import { localDate } from "../report-schedules/calendar";
import { nextReminderAt, nextCycleMonthDay } from "./model";
export type DeliveryEvidence = {
  source: "MANUAL" | "EMAIL";
  routineId?: string;
  skipRoutine?:boolean;
  platform?: string;
  reportType?: string;
  reportId?: string;
  reportCreatedAt?: Date;
  weekStart?: string | null;
  weekEnd?: string | null;
  expectedCycleToken?: string;
};
export {normalizedTaskReportType,matchesReportingRoutine} from "./completion-matching";
import {matchesReportingRoutine} from "./completion-matching";
/** Only a confirmed send or explicit owner acknowledgement completes a reporting cycle. */
export async function recordReportSent(
  tx: Prisma.TransactionClient,
  clientId: string,
  sentAt: Date,
  evidence: DeliveryEvidence = { source: "MANUAL" },
) {
  const previousClient =
    evidence.source === "MANUAL"
      ? await tx.client.findUnique({
          where: { id: clientId },
          select: { lastReportSentAt: true },
        })
      : null;
  const globalUpdate = await tx.client.updateMany({
    where: {
      id: clientId,
      OR: [{ lastReportSentAt: null }, { lastReportSentAt: { lt: sentAt } }],
    },
    data: { lastReportSentAt: sentAt },
  });
  if(evidence.skipRoutine)return {advanced:false, completionId: undefined};
  if (evidence.routineId) return recordNamedRoutineSent(tx,clientId,evidence.routineId,sentAt,evidence);
  const reminder = await tx.reportReminder.findUnique({ where: { clientId } });
  if (!reminder?.enabled) return { advanced: false };
  if(evidence.expectedCycleToken && evidence.expectedCycleToken!==reminder.cycleToken && evidence.source === "EMAIL")return {advanced:false, completionId: undefined};
  if (
    evidence.expectedCycleToken &&
    evidence.expectedCycleToken !== reminder.cycleToken
  )
    throw new ServiceError(
      "This reporting task changed. Refresh before marking it as sent.",
      409,
    );
  if (
    evidence.source === "EMAIL" &&
    (!evidence.reportId || !matchesReportingRoutine(reminder, evidence) ||
      !matchesDashboardPeriod(dashboardWindow(reminder.reportPlatform,reminder,sentAt), evidence))
  )
    return { advanced: false };
  if (
    evidence.source === "EMAIL" &&
    reminder.lastCompletedAt &&
    evidence.reportCreatedAt &&
    evidence.reportCreatedAt <= reminder.lastCompletedAt
  )
    return { advanced: false };
  if (reminder.lastCompletedAt && reminder.lastCompletedAt >= sentAt)
    return { advanced: false };
  const evidenceKey = evidence.reportId
    ? `report:${evidence.reportId}`
    : `manual:${clientId}:${reminder.cycleToken}`;
  if (
    await tx.reportReminderCompletion.findUnique({
      where: { evidenceKey },
      select: { id: true },
    })
  )
    return { advanced: false };
  if (
    (evidence.source === "EMAIL" && sentAt < reminder.configuredAt) ||
    (reminder.lastCompletedAt &&
      reminder.lastCompletedAt >= reminder.configuredAt &&
      localDate(reminder.lastCompletedAt, reminder.timezone) ===
        localDate(sentAt, reminder.timezone) &&
      reminder.nextDueAt > sentAt)
  ) {
    await tx.reportReminder.updateMany({
      where: {
        clientId,
        cycleToken: reminder.cycleToken,
        OR: [{ lastCompletedAt: null }, { lastCompletedAt: { lt: sentAt } }],
      },
      data: { lastCompletedAt: sentAt },
    });
    return { advanced: false };
  }
  const nextToken = randomUUID();
  const updated = await tx.reportReminder.updateMany({
    where: {
      clientId,
      cycleToken: reminder.cycleToken,
      OR: [{ lastCompletedAt: null }, { lastCompletedAt: { lt: sentAt } }],
    },
    data: {
      ...(reminder.cadence === "ONCE" ? { enabled: false } : {}),
      nextDueAt:
        reminder.cadence === "ONCE"
          ? reminder.nextDueAt
          : nextReminderAt(reminder, sentAt),
      monthDay:
        reminder.cadence === "MONTHLY"
          ? nextCycleMonthDay(reminder, sentAt)
          : reminder.monthDay,
      lastCompletedAt: sentAt,
      cycleToken: nextToken,
      lastCheckedAt: null,
    },
  });
  if (!updated.count) return { advanced: false };
  const completion = await tx.reportReminderCompletion.create({
    data: {
      clientId,
      reportId: evidence.reportId ?? null,
      evidenceKey,
      source: evidence.source,
      sentAt,
      dueAt: reminder.nextDueAt,
      cycleToken: reminder.cycleToken,
      completedCycleToken: nextToken,
      previousJson: JSON.stringify({
        version: 1,
        enabled: reminder.enabled,
        nextDueAt: reminder.nextDueAt.toISOString(),
        lastCompletedAt: reminder.lastCompletedAt?.toISOString() ?? null,
        monthDay: reminder.monthDay,
        clientTimestampChanged: !!globalUpdate.count,
        previousClientLastSentAt:
          previousClient?.lastReportSentAt?.toISOString() ?? null,
      }),
    },
  });
  return { advanced: true, completionId: completion.id };
}
