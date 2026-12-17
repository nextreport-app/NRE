import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import { localDate, localTimeToUtc } from "../report-schedules/calendar";
import { recordReportSent } from "../report-reminders/completion";
const instant = z.string().datetime();
const snapshotSchema = z
  .object({
    version: z.literal(1),
    enabled: z.boolean(),
    nextDueAt: instant,
    lastCompletedAt: instant.nullable(),
    monthDay: z.number().int().min(1).max(31),
    clientTimestampChanged: z.boolean(),
    previousClientLastSentAt: instant.nullable(),
  })
  .strict();
export async function completeReportingTask(
  clientId: string,
  userId: string,
  cycleToken: string,
  sentOn?: string,
  now = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    const client = await tx.client.findFirst({
      where: { id: clientId, userId },
      include: { reportReminder: true },
    });
    if (!client) throw new ServiceError("Not found", 404);
    const previous = await tx.reportReminderCompletion.findUnique({
      where: { evidenceKey: `manual:${clientId}:${cycleToken}` },
      select: { id: true, undoneAt: true },
    });
    if (previous && !previous.undoneAt)
      return { completionId: previous.id, alreadyCompleted: true };
    const r = client.reportReminder;
    if (!r?.enabled)
      throw new ServiceError("Set an active reporting routine first.", 409);
    if (r.cycleToken !== cycleToken)
      throw new ServiceError(
        "This reporting task changed. Refresh and try again.",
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
    const sentAt =
      day === today ? now : localTimeToUtc(day, r.time, r.timezone);
    if (r.lastCompletedAt && localDate(r.lastCompletedAt, r.timezone) >= day)
      throw new ServiceError(
        "A send is already recorded on this date or later. Refresh to see the current cycle.",
        409,
      );
    const result = await recordReportSent(tx, clientId, sentAt, {
      source: "MANUAL",
      expectedCycleToken: cycleToken,
    });
    if (!result.advanced)
      throw new ServiceError(
        "This cycle has already changed. Refresh to see its next date.",
        409,
      );
    return { completionId: result.completionId, alreadyCompleted: false };
  });
}
export async function undoReportingCompletion(
  clientId: string,
  userId: string,
  completionId: string,
  now = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    const client = await tx.client.findFirst({
      where: { id: clientId, userId },
      include: { reportReminder: true },
    });
    if (!client) throw new ServiceError("Not found", 404);
    const event = await tx.reportReminderCompletion.findFirst({
      where: { id: completionId, clientId },
    });
    if (!event) throw new ServiceError("Not found", 404);
    if (event.undoneAt) return { alreadyUndone: true };
    if (
      event.source !== "MANUAL" ||
      now.getTime() - event.createdAt.getTime() > 24 * 60 * 60 * 1000
    )
      throw new ServiceError(
        "Only manual completions from the past 24 hours can be undone. Email sends remain recorded.",
        409,
      );
    let snapshot: unknown;
    try {
      snapshot = JSON.parse(event.previousJson);
    } catch {
      throw new ServiceError("This completion cannot safely be restored.", 409);
    }
    const previous = snapshotSchema.safeParse(snapshot);
    if (!previous.success)
      throw new ServiceError("This completion cannot safely be restored.", 409);
    const restored = await tx.reportReminder.updateMany({
      where: {
        clientId,
        cycleToken: event.completedCycleToken,
        lastCompletedAt: event.sentAt,
      },
      data: {
        enabled: previous.data.enabled,
        nextDueAt: new Date(previous.data.nextDueAt),
        lastCompletedAt: previous.data.lastCompletedAt
          ? new Date(previous.data.lastCompletedAt)
          : null,
        monthDay: previous.data.monthDay,
        cycleToken: randomUUID(),
        lastCheckedAt: null,
      },
    });
    if (!restored.count)
      throw new ServiceError(
        "A newer send or settings change exists. This completion cannot be undone.",
        409,
      );
    await tx.reportReminderCompletion.update({
      where: { id: event.id },
      data: { undoneAt: now },
    });
    if (previous.data.clientTimestampChanged)
      await tx.client.updateMany({
        where: { id: clientId, userId, lastReportSentAt: event.sentAt },
        data: {
          lastReportSentAt: previous.data.previousClientLastSentAt
            ? new Date(previous.data.previousClientLastSentAt)
            : null,
        },
      });
    return { alreadyUndone: false };
  });
}
