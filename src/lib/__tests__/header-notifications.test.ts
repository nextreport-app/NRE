import { expect, it } from "vitest";
import type { OverviewRow } from "../agency-overview";
import {
  monitoringNotifications,
  reportNotification,
  sortNotifications,
  reportActionStatuses,
} from "../header-notifications";
const row = (change: Partial<OverviewRow> = {}) =>
  ({
    id: "one",
    name: "Example",
    currency: "USD",
    performanceFresh: true,
    comparison: { days: 7, customStart: "", customEnd: "" },
    counts: { critical: 1, review: 2, improving: 0, neutral: 0 },
    performance: { checkedAt: "2026-12-08T09:00:00Z" },
    priorityReason: "Lead campaign: cost per lead rose sharply",
    budgetFresh: false,
    budgetAttention: false,
    ...change,
  }) as OverviewRow;
it("shows critical performance, excluding routine reviews and stale checks", () => {
  expect(monitoringNotifications([row()])).toMatchObject([
    {
      account: "Example",
      severity: "critical",
      href: "/performance/meta-ads?client=one&section=performance#account-one",
    },
  ]);
  expect(monitoringNotifications([row({ performanceFresh: false })])).toEqual(
    [],
  );
  expect(
    monitoringNotifications([
      row({
        comparison: {
          days: 7,
          customStart: "2025-01-01",
          customEnd: "2025-01-07",
        },
      }),
    ]),
  ).toEqual([]);
  expect(
    monitoringNotifications([
      row({ counts: { critical: 0, review: 4, improving: 0, neutral: 0 } }),
    ]),
  ).toEqual([]);
});
it("includes fresh budget warnings, sorted after critical alerts", () => {
  const budget = row({
    counts: { critical: 0, review: 0, improving: 0, neutral: 0 },
    budgetFresh: true,
    budgetAttention: true,
    budgetLabel: "Projected overspend",
    budgetCritical: false,
    budget: {
      checkedAt: "2026-12-08T10:00:00Z",
      facts: { spent: 120 },
    } as OverviewRow["budget"],
  });
  const items = sortNotifications(monitoringNotifications([budget, row()]));
  expect(items.map((i) => i.severity)).toEqual(["critical", "warning"]);
  expect(items[1].detail).toContain("$120.00");
  expect(
    monitoringNotifications([row({ ...budget, budgetFresh: false })]),
  ).toEqual([]);
});
it("includes report actions, not upcoming runs, with account-specific destinations", () => {
  expect(reportActionStatuses).not.toContain("PENDING");
  expect(reportActionStatuses).not.toContain("GENERATING");
  expect(reportActionStatuses).not.toContain("SENT");
  const item = reportNotification({
    id: "run",
    status: "FAILED",
    updatedAt: new Date("2026-12-08"),
    schedule: { client: { id: "client&one", accountName: "Example" } },
  });
  expect(item.severity).toBe("warning");
  expect(item.href).toBe("/reports?tab=scheduled&q=Example");
});

it("opens budget warnings at the budget section and keeps the monitored performance period",()=>{const items=monitoringNotifications([row({comparison:{days:30,customStart:"",customEnd:""},budgetFresh:true,budgetAttention:true,budgetCritical:false,budgetLabel:"Projected overspend",budget:{checkedAt:"2026-12-08T10:00Z",facts:{spent:120}} as OverviewRow["budget"]})]);expect(items.find(i=>i.id==="budget:one")?.href).toBe("/performance/meta-ads?client=one&period=30&section=budget#meta-budget-one");expect(items.find(i=>i.id==="performance:one")?.href).toContain("period=30&section=performance");});
