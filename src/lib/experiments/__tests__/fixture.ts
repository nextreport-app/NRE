import type { Plan } from "../model";
export const baseline = {
  leads: 100,
  qualified: 25,
  customers: 5,
  spend: 1000,
  revenue: 2000,
};
export const plan: Plan = {
  title: "Test shorter form",
  scopeDescription: "Campaign 123 / landing page A",
  change: "Remove one optional field",
  definition:
    "Qualified = valid contact with budget. One lead-acquisition cohort, same 7-day maturity, consistent CRM attribution.",
  dataSource: "CRM cohort export",
  currency: "USD",
  metric: "qualifiedRate",
  targetPct: 10,
  maturityDays: 7,
  baselinePeriod: { start: "2026-11-01", end: "2026-11-07" },
  testPeriod: { start: "2026-11-15", end: "2026-11-21" },
  baseline,
  brief: {
    source: "Meta Ads",
    current: "November 8–14",
    previous: "November 1–7",
    observation: "Cost increased.",
    suggestion: "Test a shorter form.",
  },
};
