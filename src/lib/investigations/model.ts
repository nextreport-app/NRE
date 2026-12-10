import { z } from "zod";
import type { InvestigationEvidence } from "./analysis";
export const decisionSchema = z
  .object({
    change: z.string().trim().min(10).max(600),
    hypothesis: z.string().trim().min(10).max(1000),
    success: z.enum(["more-outcomes", "lower-cost"]),
    targetPercent: z.number().finite().min(1).max(200),
  })
  .strict()
  .refine(
    (value) => value.success !== "lower-cost" || value.targetPercent < 100,
    "A cost reduction target must be less than 100%.",
  );
export const createInvestigationSchema = z
  .object({
    id: z.string().uuid(),
    sourceKey: z.string().min(1).max(200),
    checkedAt: z.string().datetime(),
    outcome: z.enum(["metaLeads", "websiteLeads", "purchases", "linkClicks"]),
    campaignIds: z.array(z.string().min(1).max(300)).min(1).max(500),
    decision: decisionSchema,
    reviewDays: z.number().int().min(1).max(31).optional(),
    reminderEnabled: z.boolean().optional(),
  })
  .strict();
export const reviewInvestigationSchema = z
  .object({
    id: z.string().uuid(),
    version: z.number().int().positive(),
    sourceKey: z.string().min(1).max(200),
    checkedAt: z.string().datetime(),
    learning: z.string().trim().min(10).max(2000),
  })
  .strict();
export type Decision = z.infer<typeof decisionSchema>;
export type SavedBaseline = {
  evidence: InvestigationEvidence;
  checkedAt: string;
  campaignIds: string[];
  currency: string;
  timezone: string;
  actionDate: string;
  reminderEnabled?: boolean;
  reviewPeriod: { startIso: string; endIso: string };
  decision: Decision;
};
export type Review = {
  evidence: InvestigationEvidence;
  checkedAt: string;
  learning: string;
  assessment: ReturnType<typeof assessReview>;
};
export type JournalEntry = {
  id: string;
  version: number;
  status: string;
  createdAt: string;
  baseline: SavedBaseline;
  review: Review | null;
};
export const shiftDay = (day: string, days: number) =>
  new Date(Date.parse(day + "T12:00:00Z") + days * 86400000)
    .toISOString()
    .slice(0, 10);
export const periodDays = (p: { startIso: string; endIso: string }) =>
  Math.round((Date.parse(p.endIso) - Date.parse(p.startIso)) / 86400000) + 1;
export function localDay(timezone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export function reviewPeriod(actionDate: string, days: number) {
  return {
    startIso: shiftDay(actionDate, 1),
    endIso: shiftDay(actionDate, days),
  };
}
/** Frozen target; never promotes a before/after comparison to causal lift. */
export function assessReview(
  baseline: InvestigationEvidence,
  observed: InvestigationEvidence,
  decision: Decision,
) {
  const before =
    decision.success === "more-outcomes"
      ? baseline.current === null ? null : baseline.current / periodDays(baseline.period)
      : baseline.cost;
  const after =
    decision.success === "more-outcomes"
      ? observed.current === null ? null : observed.current / periodDays(observed.period)
      : observed.cost;
  if (
    !baseline.complete ||
    !observed.complete ||
    before === null ||
    after === null ||
    before <= 0
  )
    return {
      state: "inconclusive" as const,
      changePercent: null,
      reason:
        "Missing counts or a zero/undefined baseline prevent a relative target assessment.",
    };
  const changePercent = (after / before - 1) * 100;
  const met =
    decision.success === "more-outcomes"
      ? changePercent >= decision.targetPercent - 1e-8
      : changePercent <= -decision.targetPercent + 1e-8;
  if (periodDays(observed.period) < 3)
    return { state: "inconclusive" as const, changePercent, reason: "Fewer than three complete follow-up days. This is an early signal, not a reliable target verdict. Outcome comparisons use outcomes per day." };
  if (Math.min(baseline.current!, observed.current!) < 20)
    return {
      state: "inconclusive" as const,
      changePercent,
      reason:
        "Fewer than 20 outcomes in one window. The observed movement is shown, but the low-volume check withholds a target verdict.",
    };
  return {
    state: met ? ("target-met" as const) : ("target-not-met" as const),
    changePercent,
    reason:
      "Observed against your saved target (outcomes per day for volume targets). This is not a controlled experiment or evidence of causation.",
  };
}
