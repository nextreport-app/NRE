import { createHash } from "node:crypto";
import type { Client, User } from "@/generated/prisma/client";
import { prisma } from "../prisma";
import { resolveClientUser } from "../client-provider-connections";
import { getSubscriptionStatus } from "../subscription";
import { ServiceError } from "../service-error";
import { scheduleCreationId, sameScheduleTiming } from "./identity";
import {
  nextScheduledAt,
  scheduleSettingsSchema,
  type ScheduleSettings,
} from "./calendar";
import { monthlyKind, type MonthlySources } from "./monthly-settings";

export type MonthlyContext = Client & { user: User };
export function monthlyBinding(
  client: MonthlyContext,
  settings: ScheduleSettings,
) {
  const s = settings.monthly,
    user = client.user;
  if (!s || client.timezone !== settings.timezone)
    throw new ServiceError(
      "This client’s time zone changed. Review the monthly schedule again.",
      409,
    );
  if (!user.emailVerified || getSubscriptionStatus(user).isBlocked)
    throw new ServiceError(
      "An active account with a verified email is required.",
      403,
    );
  if (
    s.ga4PropertyId &&
    (s.ga4PropertyId !== client.ga4PropertyId ||
      !user.ga4Enabled ||
      !user.ga4RefreshToken)
  )
    throw new ServiceError(
      "Check the GA4 property in Connections and save the schedule again.",
      409,
    );
  if (
    s.gscSiteUrl &&
    (s.gscSiteUrl !== client.gscSiteUrl ||
      !user.gscEnabled ||
      !user.gscRefreshToken)
  )
    throw new ServiceError(
      "Check the Search Console site in Connections and save the schedule again.",
      409,
    );
  if (
    s.metaAdAccountId &&
    (s.metaAdAccountId !== client.metaAdAccountId ||
      !user.metaAdsEnabled ||
      !user.metaAccessToken)
  )
    throw new ServiceError(
      "Check the Meta Ads account in Connections and save the schedule again.",
      409,
    );
  // Never store OAuth credentials in settings. Pin the selected grants as well as
  // resource IDs. Meta rotates access tokens, so bind its user and account instead.
  return (
    "monthly:" +
    createHash("sha256")
      .update(
        JSON.stringify([
          client.id,
          client.userId,
          client.timezone,
          s.ga4PropertyId && [s.ga4PropertyId, user.ga4RefreshToken],
          s.gscSiteUrl && [s.gscSiteUrl, user.gscRefreshToken],
          s.metaAdAccountId && [
            s.metaAdAccountId,
            user.metaConnectedUserId,
            client.currency,
          ],
        ]),
      )
      .digest("hex")
  );
}
export async function loadMonthlyClient(clientId: string, userId: string) {
  const client = await prisma.client.findFirst({
    where: { id: clientId, userId },
    include: { user: true },
  });
  if (!client) throw new ServiceError("Client not found.", 404);
  return { ...client, user: await resolveClientUser(client.user, client) };
}
type Save = {
  settings: ScheduleSettings;
  requestId: string;
  scheduleId?: string;
  expectedUpdatedAt?: string;
};
export async function saveMonthlySchedule(
  clientId: string,
  userId: string,
  input: Save,
) {
  const settings = scheduleSettingsSchema.parse(input.settings);
  const client = await loadMonthlyClient(clientId, userId);
  const accountId = monthlyBinding(client, settings);
  const id =
    input.scheduleId ?? scheduleCreationId(userId, clientId, input.requestId);
  const settingsJson = JSON.stringify(settings);
  const nextRunAt = nextScheduledAt(settings);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(734019)`;
    await tx.$queryRaw`SELECT "id" FROM "Client" WHERE "id" = ${clientId} AND "userId" = ${userId} FOR SHARE`;
    const current = await tx.client.findFirst({
      where: { id: clientId, userId },
    });
    const fields = Object.keys(settings.monthly!) as (keyof MonthlySources)[];
    if (
      !current ||
      current.timezone !== client.timezone ||
      current.currency !== client.currency ||
      fields.some((k) => current[k] !== client[k])
    )
      throw new ServiceError(
        "The client’s sources changed. Reload and check the schedule.",
        409,
      );
    const saved = await tx.reportSchedule.findUnique({ where: { id } });
    if (saved && saved.clientId !== clientId)
      throw new ServiceError("Schedule not found.", 404);
    if (
      saved &&
      saved.settingsJson === settingsJson &&
      saved.accountId === accountId
    )
      return saved;
    if (
      await tx.reportSchedule.findFirst({
        where: { clientId, settingsJson, id: { not: id } },
      })
    ) {
      throw new ServiceError(
        "This schedule already exists. Edit or resume the existing schedule.",
        409,
      );
    }
    const data = {
      settingsJson,
      accountId,
      currency: client.currency,
      timezone: client.timezone,
      nextRunAt,
    };
    if (input.scheduleId) {
      if (!saved) throw new ServiceError("Schedule not found.", 404);
      const previous = scheduleSettingsSchema.parse(
        JSON.parse(saved.settingsJson),
      );
      if (
        !previous.monthly ||
        monthlyKind(previous.monthly) !== monthlyKind(settings.monthly!) ||
        input.expectedUpdatedAt !== saved.updatedAt.toISOString()
      )
        throw new ServiceError(
          "This schedule has changed. Reload and review it again.",
          409,
        );
      return tx.reportSchedule.update({
        where: { id },
        data: {
          ...data,
          nextRunAt: sameScheduleTiming(previous, settings)
            ? saved.nextRunAt
            : nextRunAt,
        },
      });
    }
    if (saved)
      throw new ServiceError(
        "This request was already saved. Reload the schedule before editing.",
        409,
      );
    return tx.reportSchedule.create({
      data: { ...data, id, clientId, enabled: true, cadence: "schedule:" + id },
    });
  });
}

export async function toggleMonthlySchedule(
  clientId: string,
  userId: string,
  id: string,
  enabled: boolean,
) {
  const client = enabled ? await loadMonthlyClient(clientId, userId) : null;
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(734019)`;
    const schedule = await tx.reportSchedule.findFirst({
      where: { id, clientId, client: { userId } },
    });
    if (!schedule) throw new ServiceError("Schedule not found.", 404);
    const settings = scheduleSettingsSchema.parse(
      JSON.parse(schedule.settingsJson),
    );
    if (!settings.monthly)
      throw new ServiceError("Choose a monthly draft schedule.", 409);
    if (client && monthlyBinding(client, settings) !== schedule.accountId)
      throw new ServiceError(
        "Connections changed. Review and save the schedule before resuming.",
        409,
      );
    if (schedule.enabled === enabled) return schedule;
    return tx.reportSchedule.update({
      where: { id },
      data: {
        enabled,
        ...(enabled ? { nextRunAt: nextScheduledAt(settings) } : {}),
      },
    });
  });
}
