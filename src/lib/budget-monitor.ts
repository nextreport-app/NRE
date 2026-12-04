import {
  buildMetaBudgetPlan,
  projectMetaBudgetSpend,
} from "./meta-budget-plan";
import {
  resolveClientUser,
  updateResolvedProviderUser,
  clientProviderGuard,
} from "@/lib/client-provider-connections";
import { timezonesEquivalent } from "@/lib/timezone-equivalence";
import { budgetAlertKey } from "./budget-alert-key";
import { prisma } from "./prisma";
import { ServiceError } from "./service-error";
import {
  budgetWindow,
  budgetSourcePresentation,
  budgetFacts,
  effectiveBudgetTolerance,
  readBudgetSnapshot,
  type BudgetSnapshot,
} from "./budget-monitor-facts";
import {
  fetchMetaBudgetSettings,
  fetchMetaAccountSpend,
  fetchMetaAdAccountMetadata,
  ensureFreshMetaAccessToken,
} from "./meta-api";
import { decryptMetaToken, encryptMetaToken } from "./meta-token-storage";
import { queueEmail, deliverQueuedEmail } from "./email-delivery";
import { getSubscriptionStatus } from "./subscription";

/** Database lease prevents concurrent scans; account settings are rechecked before committing facts. */
export async function checkClientBudget(
  id: string,
  userId: string,
  now = new Date(),
  preview = false,
) {
  const client = await prisma.client.findUnique({
    where: { id },
    include: { user: true },
  });
  if (!client || client.userId !== userId)
    throw new ServiceError("Not found", 404);
  client.user = await resolveClientUser(client.user, client);
  if (getSubscriptionStatus(client.user).isBlocked) {
    await prisma.client.updateMany({
      where: { id, userId },
      data: { budgetMonitorLastAttemptAt: now },
    });
    throw new ServiceError("An active trial or subscription is required.", 403);
  }
  if (!client.budgetMonitorEnabled && !preview)
    throw new ServiceError("Enable budget monitoring first.");
  if (!client.metaAdAccountId)
    throw new ServiceError("Link a Meta ad account first.");
  const claimed = await prisma.client.updateMany({
    where: {
      id,
      budgetMonitorEnabled: client.budgetMonitorEnabled,
      OR: [
        { budgetMonitorLeaseUntil: null },
        { budgetMonitorLeaseUntil: { lte: now } },
      ],
      AND: [
        {
          OR: [
            { budgetMonitorLastAttemptAt: null },
            {
              budgetMonitorLastAttemptAt: {
                lte: new Date(now.getTime() - 5 * 60000),
              },
            },
          ],
        },
      ],
    },
    data: {
      budgetMonitorLeaseUntil: new Date(now.getTime() + 4 * 60000),
      budgetMonitorLastAttemptAt: now,
    },
  });
  if (!claimed.count)
    throw new ServiceError(
      "A check is running or was attempted recently. Retry in five minutes.",
      429,
      300,
    );
  const config = {
    monthlyBudget: client.monthlyBudget,
    currency: client.currency,
    timezone: client.timezone,
    metaAdAccountId: client.metaAdAccountId,
    budgetMonitorTolerance: client.budgetMonitorTolerance,
  };
  const window = budgetWindow(client.timezone, now);
  const where = {
    id,
    budgetMonitorLastAttemptAt: now,
    budgetMonitorEnabled: client.budgetMonitorEnabled,
    ...config,
  };
  let snapshot: BudgetSnapshot;
  try {
    if (!client.user.metaAccessToken)
      throw new ServiceError(
        "Reconnect Meta Ads for this client in Client settings.",
      );
    const fresh = await ensureFreshMetaAccessToken({
      accessToken: decryptMetaToken(client.user.metaAccessToken),
      tokenExpiresAt: client.user.metaTokenExpiresAt,
    });
    if (fresh.refreshed)
      await updateResolvedProviderUser(
        {
          where: { id: userId },
          data: {
            metaAccessToken: encryptMetaToken(fresh.accessToken),
            metaTokenExpiresAt: fresh.tokenExpiresAt,
          },
        },
        client.user,
      );
    const credentialGuard = clientProviderGuard(client.user, "meta");
    if (credentialGuard)
      Object.assign(where, { providerConnections: { some: credentialGuard } });
    const account = await fetchMetaAdAccountMetadata(
      fresh.accessToken,
      client.metaAdAccountId,
    );
    if (
      account.currency !== client.currency ||
      !timezonesEquivalent(account.timezone_name, client.timezone)
    )
      throw new ServiceError(
        "Client currency/timezone must match the linked Meta account. Update Client settings before monitoring.",
      );
    const [spent, completedSpend] = await Promise.all([
      fetchMetaAccountSpend(
        fresh.accessToken,
        client.metaAdAccountId,
        window.start,
        window.today,
      ),
      window.completedEnd
        ? fetchMetaAccountSpend(
            fresh.accessToken,
            client.metaAdAccountId,
            window.start,
            window.completedEnd,
          )
        : Promise.resolve(null),
    ]);
    // A check crossing midnight/month rollover must not be presented as today's complete scope.
    if (budgetWindow(client.timezone).today !== window.today)
      throw new ServiceError(
        "The account calendar changed during this check. Retry for the new day.",
      );
    const previous = readBudgetSnapshot(
      client.budgetMonitorSnapshot,
      config,
      now,
    );
    let metaBudget: BudgetSnapshot["metaBudget"];
    let metaBudgetError: string | undefined;
    try {
      const settings = await fetchMetaBudgetSettings(
        fresh.accessToken,
        client.metaAdAccountId,
      );
      metaBudget = buildMetaBudgetPlan(
        settings,
        client.currency,
        client.timezone,
        window,
        completedSpend ?? 0,
        previous?.metaBudget,
      );
    } catch (error) {
      if (!client.monthlyBudget) throw error;
      metaBudgetError =
        "Meta settings could not sync; the approved target is still monitored.";
      // Approved-budget monitoring remains usable if optional configuration discovery fails.
    }
    if (budgetWindow(client.timezone).today !== window.today)
      throw new ServiceError(
        "The account calendar changed during sync. Retry for the new day.",
      );
    const target =
      client.monthlyBudget && client.monthlyBudget > 0
        ? client.monthlyBudget
        : metaBudget?.target;
    const facts =
      target && target > 0
        ? budgetFacts(
            target,
            spent,
            completedSpend,
            window,
            effectiveBudgetTolerance({ ...config, monthlyBudget: target }),
          )
        : undefined;
    if (!client.monthlyBudget && facts) {
      // Forecast from post-observation completed days, not unknowable historical budgets.
      const plan = metaBudget!;
      const forecast = projectMetaBudgetSpend(
        plan,
        completedSpend,
        spent,
        window,
      );
      const adjusted =
        forecast === null
          ? null
          : (forecast / window.days) * window.completedDays;
      Object.assign(
        facts,
        budgetFacts(
          target!,
          spent,
          adjusted,
          window,
          effectiveBudgetTolerance({ ...config, monthlyBudget: target! }),
        ),
      );
      if (!plan.alertReady || forecast === null) facts.alertable = false;
    }
    snapshot = {
      version: 2,
      config,
      month: window.month,
      checkedAt: new Date().toISOString(),
      facts,
      metaBudget,
      metaBudgetError,
      monthSpend: spent,
    };
    const saved = await prisma.client.updateMany({
      where,
      data: { budgetMonitorSnapshot: JSON.stringify(snapshot) },
    });
    if (!saved.count)
      throw new ServiceError(
        "Budget settings changed during the check. Refresh and check again.",
        409,
      );
  } catch (error) {
    const previous = readBudgetSnapshot(
      client.budgetMonitorSnapshot,
      config,
      now,
    );
    snapshot = {
      version: 2,
      config,
      month: window.month,
      checkedAt: previous?.checkedAt ?? now.toISOString(),
      facts: previous?.facts,
      metaBudget: previous?.metaBudget,
      monthSpend: previous?.monthSpend,
      error:
        error instanceof ServiceError
          ? error.message
          : "Meta budget sync failed. Reconnect Meta or retry; prior spend is not a fresh check.",
    };
    await prisma.client.updateMany({
      where,
      data: {
        budgetMonitorSnapshot: JSON.stringify(snapshot),
        budgetMonitorLeaseUntil: null,
      },
    });
    return snapshot;
  }
  if (!client.budgetMonitorEnabled) {
    await prisma.client.updateMany({
      where,
      data: { budgetMonitorLeaseUntil: null },
    });
    return snapshot;
  }
  try {
    const target =
      client.monthlyBudget && client.monthlyBudget > 0
        ? client.monthlyBudget
        : snapshot.metaBudget?.target;
    const alertConfig = {
      ...config,
      monthlyBudget: target ?? null,
      budgetSource: client.monthlyBudget
        ? ("approved" as const)
        : ("meta" as const),
    };
    const presentation =
      snapshot.facts && target
        ? budgetSourcePresentation(
            snapshot.facts,
            target,
            client.currency,
            window.days - window.completedDays,
            !client.monthlyBudget,
            snapshot.metaBudget?.alertReady ?? true,
          )
        : null;
    if (
      (client.budgetMonitorEmailEnabled || presentation?.tone === "critical") &&
      snapshot.facts?.alertable
    ) {
      const current = await prisma.client.findFirst({
        where: {
          ...where,
          ...(presentation?.tone === "critical"
            ? {}
            : { budgetMonitorEmailEnabled: true }),
        },
      });
      if (current) {
        const key = budgetAlertKey(
          id,
          window.month,
          alertConfig,
          snapshot.facts!.level,
          presentation!.tone,
        );
        const money = (n: number) =>
          new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: client.currency,
          }).format(n);
        const alert = budgetSourcePresentation(
          snapshot.facts!,
          target!,
          client.currency,
          window.days - window.completedDays,
          !client.monthlyBudget,
          snapshot.metaBudget?.alertReady ?? true,
        );
        const title = alert.title;
        const text = `${alert.tone === "critical" ? "CRITICAL" : "BUDGET WARNING"} · ${client.accountName}: ${title}.\n${alert.description}\n${client.monthlyBudget ? "Approved monthly ad spend (excluding tax)" : "Meta-based monthly plan (estimate, not a spending cap)"}: ${money(target!)}.\nSpend this month through ${window.today}: ${money(snapshot.facts!.spent)}.\n${snapshot.facts!.projected === null ? "Projection unavailable until three full days have elapsed." : `Projected month-end spend: ${money(snapshot.facts!.projected)} (estimate from completed days).`}\nAllowed variance: ${money(snapshot.facts!.tolerance)}.\n${snapshot.facts!.level === "underspend" ? `Projected month-end shortfall: ${money(snapshot.facts!.projectedShortfall!)}. Review delivery and budget pacing.` : ""}\nLast checked: ${snapshot.checkedAt}.\nReview: https://nextreport.in/clients/${encodeURIComponent(id)}#budget-monitor\nRead-only monitoring cannot adjust spend; Meta data can be delayed. Adjust campaigns in Ads Manager.`;
        await queueEmail({
          key,
          kind: "BUDGET_ALERT",
          userId,
          payload: {
            to: [client.user.email],
            subject: `NextReport ${alert.tone === "critical" ? "critical budget alert" : "budget warning"} — ${client.accountName}`,
            text,
            html: `<pre style="white-space:pre-wrap;font:14px Arial,sans-serif">${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</pre>`,
          },
        });
        const delivery = await deliverQueuedEmail(key);
        if (!delivery.accepted)
          snapshot.emailError =
            "Email has not been confirmed sent. Check again later; the in-app alert remains available.";
      }
    }
  } catch {
    snapshot.emailError =
      "Email could not be confirmed sent. The in-app alert remains available.";
  }
  await prisma.client.updateMany({
    where,
    data: {
      budgetMonitorSnapshot: JSON.stringify(snapshot),
      budgetMonitorLeaseUntil: null,
    },
  });
  return snapshot;
}
