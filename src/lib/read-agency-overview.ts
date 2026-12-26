import { prisma } from "@/lib/prisma";
import { overviewRow, type OverviewRow } from "./agency-overview";

/** Owner-scoped saved snapshots only. Opening the list never starts a provider job. */
export async function readAgencyOverview(userId: string) {
  const clients = await prisma.client.findMany({
    where: { userId },
    orderBy: { accountName: "asc" },
    select: {
      id: true,
      accountName: true,
      currency: true,
      timezone: true,
      monthlyBudget: true,
      metaAdAccountId: true,
      budgetMonitorEnabled: true,
      budgetMonitorTolerance: true,
      budgetMonitorSnapshot: true,
      budgetMonitorLeaseUntil: true,
      performanceMonitorEnabled: true,
      performanceMonitorEmailEnabled: true,
      performanceMonitorSnapshot: true,
      performanceMonitorLeaseUntil: true,
      performanceWindowDays: true,
      performanceCustomStart: true,
      performanceCustomEnd: true,
      performanceTargetRules: true,
    },
  });
  const now = new Date();
  return { asOf: now.toISOString(), clients: clients.map((c) => overviewRow(c, now)) };
}

// Account details are fetched separately on selection. Never put this compact
// version into the browser cache used by the full dashboard.
export function portfolioSummary(row: OverviewRow): OverviewRow {
  return {
    ...row,
    performance: row.performance ? { ...row.performance, facts: undefined } : null,
    targets: {},
    portfolio: { ...row.portfolio, lead: null },
    priorityReason: null,
  };
}
