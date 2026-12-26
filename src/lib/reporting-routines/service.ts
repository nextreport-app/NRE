import { dashboardWindow, matchesDashboardPeriod } from "../reporting-desk/workflow";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import {
  reminderSettingsSchema,
  reminderFirstDue,
  nextReminderAt,
  nextCycleMonthDay,
} from "../report-reminders/model";
import { matchesReportingRoutine } from "../report-reminders/completion-matching";
import { localDate, localTimeToUtc } from "../report-schedules/calendar";

export const namedRoutineSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    settings: reminderSettingsSchema,
  })
  .strict()
  .refine(
    (v) => !v.settings.emailEnabled,
    "Additional routines appear in To send. Email reminders are managed by the original routine.",
  );
type Settings = z.infer<typeof namedRoutineSchema>;
export async function saveNamedRoutine(
  clientId: string,
  userId: string,
  input: Settings,
  id?: string,
  creationId?: string,
) {
  return prisma.$transaction(async (tx) => {
    // Serialize creates per client so the limit holds under concurrent requests.
    const owned = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "Client" WHERE id = ${clientId} AND "userId" = ${userId} FOR UPDATE`;
    if (!owned.length) throw new ServiceError("Not found", 404);
    const lookupId = id ?? creationId;
    const existing = lookupId
      ? await tx.reportingRoutine.findFirst({
          where: { id: lookupId, clientId },
        })
      : null;
    if (id && !existing) throw new ServiceError("Not found", 404);
    if (
      !existing &&
      (await tx.reportingRoutine.count({ where: { clientId } })) >= 20
    )
      throw new ServiceError(
        "Each client can have up to 20 additional routines. Reuse an existing routine.",
        409,
      );
    if (
      (id &&
        input.settings.expectedCycleToken !== (existing?.cycleToken ?? null)) ||
      (!id && input.settings.expectedCycleToken !== null)
    )
      throw new ServiceError(
        "This routine changed. Refresh before saving.",
        409,
      );
    const s = input.settings;
    const sameScope =
      existing &&
      matchesReportingRoutine(existing, {
        platform: s.reportPlatform,
        reportType: s.reportType,
      });
    const data = {
      name: input.name,
      reportPlatform: s.reportPlatform,
      reportType: s.reportType,
      enabled: s.enabled,
      cadence: s.cadence,
      intervalDays:
        s.cadence === "WEEKLY"
          ? 7
          : s.cadence === "FORTNIGHTLY"
            ? 14
            : s.intervalDays,
      monthDay:
        s.cadence === "MONTHLY_FIXED"
          ? (s.monthDay ?? Number(s.firstDate.slice(-2)))
          : s.cadence === "MONTHLY" &&
              existing?.cadence === "MONTHLY" &&
              localDate(existing.nextDueAt, s.timezone) === s.firstDate
            ? existing.monthDay
            : Number(s.firstDate.slice(-2)),
      time: s.time,
      timezone: s.timezone,
      leadDays: s.leadDays,
      nextDueAt: reminderFirstDue(s),
      lastCompletedAt: sameScope ? existing.lastCompletedAt : null,
      cycleToken: randomUUID(),
      configuredAt: new Date(),
    };
    if (
      existing &&
      Object.entries(data).every(
        ([key, value]) =>
          key === "cycleToken" ||
          key === "configuredAt" ||
          (value instanceof Date
            ? (
                existing[key as keyof typeof existing] as Date | null
              )?.getTime() === value.getTime()
            : existing[key as keyof typeof existing] === value),
      )
    )
      return existing;
    if (!existing)
      return tx.reportingRoutine.create({
        data: { ...(creationId ? { id: creationId } : {}), clientId, ...data },
      });
    if (!id)
      throw new ServiceError(
        "This routine was already created and has since changed. Refresh to see it.",
        409,
      );
    const saved = await tx.reportingRoutine.updateMany({
      where: {
        id: existing.id,
        cycleToken: existing.cycleToken,
        lastCompletedAt: existing.lastCompletedAt,
      },
      data,
    });
    if (!saved.count)
      throw new ServiceError(
        "A send or settings change happened while saving. Refresh and try again.",
        409,
      );
    return { ...existing, ...data };
  });
}
export type NamedEvidence = {
  source: "MANUAL" | "EMAIL";
  reportId?: string;
  platform?: string;
  reportType?: string;
  reportCreatedAt?: Date;
  weekStart?: string | null;
  weekEnd?: string | null;
  expectedCycleToken?: string;
};
/** Called inside the accepted-email transaction. An explicitly selected routine never completes the original task. */
export async function recordNamedRoutineSent(
  tx: Prisma.TransactionClient,
  clientId: string,
  id: string,
  sentAt: Date,
  e: NamedEvidence,
) {
  await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId} FOR UPDATE`;
  const r = await tx.reportingRoutine.findFirst({ where: { id, clientId } });
  if (!r?.enabled) return { advanced: false };
  if (e.expectedCycleToken && r.cycleToken !== e.expectedCycleToken) {
    if (e.source === "EMAIL") return { advanced: false };
    throw new ServiceError("This routine changed. Refresh and try again.", 409);
  }
  if (
    e.source === "EMAIL" &&
    (!e.reportId ||
      !matchesReportingRoutine(r, e) ||
      !matchesDashboardPeriod(dashboardWindow(r.reportPlatform,r,sentAt), e) ||
      sentAt < r.configuredAt ||
      (r.lastCompletedAt &&
        e.reportCreatedAt &&
        e.reportCreatedAt <= r.lastCompletedAt))
  )
    return { advanced: false };
  if (r.lastCompletedAt && r.lastCompletedAt >= sentAt)
    return { advanced: false };
  const evidenceKey = e.reportId
    ? `routine:${id}:report:${e.reportId}`
    : `routine:${id}:manual:${r.cycleToken}`;
  if (
    await tx.reportingRoutineCompletion.findUnique({ where: { evidenceKey } })
  )
    return { advanced: false };
  // A second send today must not advance tomorrow's task, but must invalidate Undo of an earlier send.
  if (
    r.lastCompletedAt &&
    localDate(r.lastCompletedAt, r.timezone) ===
      localDate(sentAt, r.timezone) &&
    r.nextDueAt > sentAt
  ) {
    await tx.reportingRoutine.updateMany({
      where: {
        id,
        cycleToken: r.cycleToken,
        lastCompletedAt: r.lastCompletedAt,
      },
      data: { lastCompletedAt: sentAt },
    });
    return { advanced: false };
  }
  const token = randomUUID();
  const saved = await tx.reportingRoutine.updateMany({
    where: { id, cycleToken: r.cycleToken, lastCompletedAt: r.lastCompletedAt },
    data: {
      enabled: r.cadence === "ONCE" ? false : r.enabled,
      nextDueAt: r.cadence === "ONCE" ? r.nextDueAt : nextReminderAt(r, sentAt),
      monthDay:
        r.cadence === "MONTHLY" ? nextCycleMonthDay(r, sentAt) : r.monthDay,
      lastCompletedAt: sentAt,
      cycleToken: token,
    },
  });
  if (!saved.count) return { advanced: false };
  const previousClient =
    e.source === "MANUAL"
      ? await tx.client.findUnique({
          where: { id: clientId },
          select: { lastReportSentAt: true },
        })
      : null;
  const globalUpdate =
    e.source === "MANUAL"
      ? await tx.client.updateMany({
          where: {
            id: clientId,
            OR: [
              { lastReportSentAt: null },
              { lastReportSentAt: { lt: sentAt } },
            ],
          },
          data: { lastReportSentAt: sentAt },
        })
      : { count: 0 };
  const event = await tx.reportingRoutineCompletion.create({
    data: {
      routineId: id,
      evidenceKey,
      source: e.source,
      reportId: e.reportId,
      sentAt,
      dueAt: r.nextDueAt,
      cycleToken: r.cycleToken,
      completedCycleToken: token,
      previousJson: JSON.stringify({
        version: 1,
        enabled: r.enabled,
        nextDueAt: r.nextDueAt.toISOString(),
        lastCompletedAt: r.lastCompletedAt?.toISOString() ?? null,
        monthDay: r.monthDay,
        clientTimestampChanged: !!globalUpdate.count,
        previousClientLastSentAt:
          previousClient?.lastReportSentAt?.toISOString() ?? null,
      }),
    },
  });
  return { advanced: true, completionId: event.id };
}
export async function completeNamedRoutine(
  clientId: string,
  userId: string,
  id: string,
  cycleToken: string,
  sentOn?: string,
  now = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    const owned = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "Client" WHERE id = ${clientId} AND "userId" = ${userId} FOR UPDATE`;
    if (!owned.length) throw new ServiceError("Not found", 404);
    const r = await tx.reportingRoutine.findFirst({
      where: { id, clientId, client: { userId } },
    });
    if (!r) throw new ServiceError("Not found", 404);
    const old = await tx.reportingRoutineCompletion.findUnique({
      where: { evidenceKey: `routine:${id}:manual:${cycleToken}` },
    });
    if (old && !old.undoneAt)
      return { alreadyCompleted: true, completionId: old.id };
    if (!r.enabled || r.cycleToken !== cycleToken)
      throw new ServiceError(
        "This routine changed. Refresh and try again.",
        409,
      );
    const today = localDate(now, r.timezone),
      day = sentOn ?? today;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day + "T12:00Z").toISOString().slice(0, 10) !== day ||
      day > today ||
      Date.parse(today) - Date.parse(day) > 365 * 86400000
    )
      throw new ServiceError(
        "Choose an actual sent date within the past year, ending today.",
        400,
      );
    if (r.lastCompletedAt && localDate(r.lastCompletedAt, r.timezone) >= day)
      throw new ServiceError(
        "A send is already recorded on this date or later.",
        409,
      );
    const result = await recordNamedRoutineSent(
      tx,
      clientId,
      id,
      day === today ? now : localTimeToUtc(day, r.time, r.timezone),
      { source: "MANUAL", expectedCycleToken: cycleToken },
    );
    if (!result.advanced)
      throw new ServiceError(
        "This cycle changed. Refresh to see its next date.",
        409,
      );
    return { ...result, alreadyCompleted: false };
  });
}
const snapshot = z
  .object({
    version: z.literal(1),
    enabled: z.boolean(),
    nextDueAt: z.string().datetime(),
    lastCompletedAt: z.string().datetime().nullable(),
    monthDay: z.number().int().min(1).max(31),
    clientTimestampChanged: z.boolean(),
    previousClientLastSentAt: z.string().datetime().nullable(),
  })
  .strict();
export async function undoNamedRoutine(
  clientId: string,
  userId: string,
  id: string,
  completionId: string,
  now = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    const owned = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "Client" WHERE id = ${clientId} AND "userId" = ${userId} FOR UPDATE`;
    if (!owned.length) throw new ServiceError("Not found", 404);
    const r = await tx.reportingRoutine.findFirst({
      where: { id, clientId, client: { userId } },
    });
    if (!r) throw new ServiceError("Not found", 404);
    const event = await tx.reportingRoutineCompletion.findFirst({
      where: { id: completionId, routineId: id },
    });
    if (!event) throw new ServiceError("Not found", 404);
    if (event.undoneAt) return { alreadyUndone: true };
    if (
      event.source !== "MANUAL" ||
      now.getTime() - event.createdAt.getTime() > 86400000
    )
      throw new ServiceError(
        "Only manual completions from the past 24 hours can be undone.",
        409,
      );
    let parsed;
    try {
      parsed = snapshot.safeParse(JSON.parse(event.previousJson));
    } catch {
      throw new ServiceError("This completion cannot safely be restored.", 409);
    }
    if (!parsed.success)
      throw new ServiceError("This completion cannot safely be restored.", 409);
    const p = parsed.data;
    const saved = await tx.reportingRoutine.updateMany({
      where: {
        id,
        cycleToken: event.completedCycleToken,
        lastCompletedAt: event.sentAt,
      },
      data: {
        enabled: p.enabled,
        nextDueAt: new Date(p.nextDueAt),
        monthDay: p.monthDay,
        lastCompletedAt: p.lastCompletedAt ? new Date(p.lastCompletedAt) : null,
        cycleToken: randomUUID(),
      },
    });
    if (!saved.count)
      throw new ServiceError(
        "A newer send or settings change exists. This completion cannot be undone.",
        409,
      );
    await tx.reportingRoutineCompletion.update({
      where: { id: event.id },
      data: { undoneAt: now },
    });
    const anotherSendAtSameTime =
      p.clientTimestampChanged &&
      ((await tx.reportReminderCompletion.count({
        where: { clientId, sentAt: event.sentAt, undoneAt: null },
      })) > 0 ||
        (await tx.reportingRoutineCompletion.count({
          where: {
            id: { not: event.id },
            routine: { clientId },
            sentAt: event.sentAt,
            undoneAt: null,
          },
        })) > 0);
    if (p.clientTimestampChanged && !anotherSendAtSameTime)
      await tx.client.updateMany({
        where: { id: clientId, userId, lastReportSentAt: event.sentAt },
        data: {
          lastReportSentAt: p.previousClientLastSentAt
            ? new Date(p.previousClientLastSentAt)
            : null,
        },
      });
    return { alreadyUndone: false };
  });
}
