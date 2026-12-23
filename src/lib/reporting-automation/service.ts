import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import {
  recordReportSent,
  type DeliveryEvidence,
} from "../report-reminders/completion";
import { routineKey, automationMatches } from "./model";
export { routineKey, automationMatches } from "./model";
async function target(
  tx: Prisma.TransactionClient,
  clientId: string,
  routineId?: string,
) {
  const r = routineId
    ? await tx.reportingRoutine.findFirst({
        where: { id: routineId, clientId },
      })
    : await tx.reportReminder.findUnique({ where: { clientId } });
  if (!r) throw new ServiceError("Save a reporting routine first.", 409);
  return r;
}
export async function readAutomationLink(
  clientId: string,
  userId: string,
  routineId?: string,
) {
  return prisma.$transaction(async (tx) => {
    if (
      !(await tx.client.findFirst({
        where: { id: clientId, userId },
        select: { id: true },
      }))
    )
      throw new ServiceError("Not found", 404);
    const r = await target(tx, clientId, routineId);
    const schedules = (
      await tx.reportSchedule.findMany({
        where: { clientId },
        orderBy: { createdAt: "asc" },
      })
    )
      .filter((s) => automationMatches(clientId, r, s))
      .map((s) => ({
        id: s.id,
        cadence: JSON.parse(s.settingsJson).cadence ?? s.cadence,
        intervalDays: JSON.parse(s.settingsJson).intervalDays as number | undefined,
        enabled: s.enabled,
        nextRunAt: s.nextRunAt.toISOString(),
      }));
    const current = await tx.reportRoutineAutomation.findUnique({
      where: { routineKey: routineKey(clientId, routineId) },
    });
    return {
      cycleToken: r.cycleToken,
      source: r.reportPlatform,
      reportType: r.reportType,
      current: current
        ? { scheduleId: current.scheduleId, version: current.version }
        : null,
      schedules,
    };
  });
}
export async function saveAutomationLink(
  clientId: string,
  userId: string,
  input: {
    routineId?: string;
    scheduleId: string | null;
    expectedCycleToken: string;
    expectedVersion: string | null;
  },
) {
  return prisma.$transaction(async (tx) => {
    const owned = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "Client" WHERE id=${clientId} AND "userId"=${userId} FOR UPDATE`;
    if (!owned.length) throw new ServiceError("Not found", 404);
    const r = await target(tx, clientId, input.routineId),
      key = routineKey(clientId, input.routineId);
    if (r.cycleToken !== input.expectedCycleToken)
      throw new ServiceError(
        "This routine changed. Reload before linking an automation.",
        409,
      );
    const current = await tx.reportRoutineAutomation.findUnique({
      where: { routineKey: key },
    });
    if ((current?.version ?? null) !== input.expectedVersion)
      throw new ServiceError(
        "This automation link changed. Reload before saving.",
        409,
      );
    if (!input.scheduleId) {
      if (current)
        await tx.reportRoutineAutomation.delete({ where: { routineKey: key } });
      return;
    }
    const schedule = await tx.reportSchedule.findFirst({
      where: { id: input.scheduleId, clientId },
    });
    if (!schedule || !automationMatches(clientId, r, schedule))
      throw new ServiceError(
        "Choose this client’s automation with the same report source and format.",
        400,
      );
    const other = await tx.reportRoutineAutomation.findUnique({
      where: { scheduleId: schedule.id },
    });
    if (other && other.routineKey !== key)
      throw new ServiceError(
        "This automation is linked to another reporting routine. Unlink it there first.",
        409,
      );
    if (current?.scheduleId === schedule.id) return;
    const data = { scheduleId: schedule.id, version: randomUUID() };
    if (current)
      await tx.reportRoutineAutomation.update({
        where: { routineKey: key },
        data,
      });
    else
      await tx.reportRoutineAutomation.create({
        data: {
          routineKey: key,
          clientId,
          routineId: input.routineId ?? null,
          primaryClientId: input.routineId ? null : clientId,
          ...data,
        },
      });
  });
}
export type RoutineDeliveryEvidence = {
  routineKey: string;
  version: string;
  cycleToken: string;
};
export async function captureRoutineDelivery(
  tx: Prisma.TransactionClient,
  scheduleId: string,
): Promise<RoutineDeliveryEvidence | null> {
  const link = await tx.reportRoutineAutomation.findUnique({
    where: { scheduleId },
    include: { routine: true, primaryRoutine: true, schedule: true },
  });
  const r = link?.routine ?? link?.primaryRoutine;
  if (
    !link ||
    !r?.enabled ||
    !automationMatches(link.clientId, r, link.schedule)
  )
    return null;
  return {
    routineKey: link.routineKey,
    version: link.version,
    cycleToken: r.cycleToken,
  };
}
export async function recordScheduledDelivery(
  tx: Prisma.TransactionClient,
  scheduleId: string,
  clientId: string,
  sentAt: Date,
  evidence: DeliveryEvidence,
  frozen: RoutineDeliveryEvidence | null | undefined,
) {
  await tx.$queryRaw`SELECT id FROM "Client" WHERE id=${clientId} FOR UPDATE`;
  const link = await tx.reportRoutineAutomation.findUnique({
      where: { scheduleId },
      include: { routine: true, primaryRoutine: true, schedule: true },
    }),
    r = link?.routine ?? link?.primaryRoutine;
  if (
    frozen &&
    link &&
    r?.enabled &&
    link.clientId === clientId &&
    link.routineKey === frozen.routineKey &&
    link.version === frozen.version &&
    r.cycleToken === frozen.cycleToken &&
    automationMatches(clientId, r, link.schedule)
  )
    return recordReportSent(tx, clientId, sentAt, {
      ...evidence,
      ...(link.routineId ? { routineId: link.routineId } : {}),
      expectedCycleToken: frozen.cycleToken,
    });
  // Legacy queued emails retain their original primary-task behavior only if no explicit link supersedes it.
  return recordReportSent(tx, clientId, sentAt, {
    ...evidence,
    skipRoutine: !(frozen === undefined && !link),
  });
}
