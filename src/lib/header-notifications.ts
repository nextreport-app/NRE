import type { OverviewRow } from "./agency-overview";
export interface HeaderNotification {
  id: string;
  account: string;
  accountId?: string;
  title: string;
  detail: string;
  href: string;
  severity: "critical" | "warning" | "action";
  updatedAt: string;
}
/** Use the dashboard/email signal evaluator and freshness rules, not raw percentage changes. */
export function monitoringNotifications(
  rows: OverviewRow[],
): HeaderNotification[] {
  return rows.flatMap((row) => {
    const href = `/performance/meta-ads?client=${encodeURIComponent(row.id)}${row.comparison.days === 30 ? "&period=30" : ""}`,
      items: HeaderNotification[] = [];
    if (
      row.performanceFresh &&
      !row.comparison.customStart &&
      row.counts.critical > 0
    )
      items.push({
        id: `performance:${row.id}`,
        account: row.name,
        accountId: row.id,
        title: "Critical performance alert",
        detail:
          row.priorityReason ??
          `${row.counts.critical} campaigns need urgent review.`,
        href: `${href}&section=performance#account-${encodeURIComponent(row.id)}`,
        severity: "critical",
        updatedAt: row.performance!.checkedAt,
      });
    if (row.budgetFresh && row.budgetAttention) {
      const facts = row.budget!.facts!;
      items.push({
        id: `budget:${row.id}`,
        account: row.name,
        accountId: row.id,
        title: row.budgetLabel,
        detail: `Spent ${new Intl.NumberFormat("en", { style: "currency", currency: row.currency, maximumFractionDigits: 2 }).format(facts.spent)} this month.`,
        href: `${href}&section=budget#meta-budget-${encodeURIComponent(row.id)}`,
        severity: row.budgetCritical ? "critical" : "warning",
        updatedAt: row.budget!.checkedAt,
      });
    }
    return items;
  });
}
export const reportActionStatuses = ["READY", "APPROVED", "FAILED", "REVIEW"];
export function reportNotification(run: {
  id: string;
  status: string;
  updatedAt: Date;
  schedule: { client: { id: string; accountName: string } };
}): HeaderNotification {
  const labels: Record<string, string> = {
    READY: "Report awaiting review",
    APPROVED: "Report ready to send",
    FAILED: "Report preparation failed",
    REVIEW: "Report delivery needs review",
  };
  return {
    id: `report:${run.id}`,
    account: run.schedule.client.accountName,
    accountId: run.schedule.client.id,
    title: labels[run.status] ?? "Report needs attention",
    detail: ["FAILED", "REVIEW"].includes(run.status)
      ? "Review this account’s scheduled report."
      : "Review and complete this report’s next step.",
    href: `/reports?tab=scheduled&q=${encodeURIComponent(run.schedule.client.accountName)}`,
    severity: ["FAILED", "REVIEW"].includes(run.status) ? "warning" : "action",
    updatedAt: run.updatedAt.toISOString(),
  };
}
export function sortNotifications(items: HeaderNotification[]) {
  const rank = { critical: 0, warning: 1, action: 2 };
  return [...items].sort(
    (a, b) =>
      rank[a.severity] - rank[b.severity] ||
      Date.parse(b.updatedAt) - Date.parse(a.updatedAt) ||
      a.id.localeCompare(b.id),
  );
}
