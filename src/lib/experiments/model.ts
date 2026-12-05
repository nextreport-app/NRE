import { z } from "zod";
import {
  crmMappingSchema,
  crmCountUnitMatches,
  type CrmMapping,
} from "./crm-mapping";

const text = (max: number) => z.string().trim().min(1).max(max);
export const dateSchema = z
  .string()
  .refine(
    (value) =>
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value + "T12:00Z")) &&
      new Date(value + "T12:00Z").toISOString().slice(0, 10) === value,
    "Use a real calendar date.",
  );
export const periodSchema = z
  .object({ start: dateSchema, end: dateSchema })
  .strict()
  .refine((p) => p.end >= p.start, "End must follow start.")
  .refine((p) => days(p) <= 366, "Use at most 366 days.");
export const scopeSchema = z.discriminatedUnion("provider", [
  z
    .object({
      provider: z.enum(["meta", "ga4", "gsc"]),
      clientId: text(100),
      sourceKey: text(500),
    })
    .strict(),
  z
    .object({
      provider: z.literal("social"),
      propertyId: text(100),
      sourceKey: z.enum([
        "facebook:all",
        "facebook:organic",
        "facebook:paid",
        "instagram:all",
        "instagram:organic",
        "instagram:paid",
      ]),
    })
    .strict(),
]);
export type ExperimentScope = z.infer<typeof scopeSchema>;
const amount = z
  .number()
  .finite()
  .min(0)
  .max(1e12)
  .refine(
    (n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.001,
    "Use at most two decimal places.",
  )
  .nullable();
const count = z.number().int().min(0).max(1e9).nullable();
export const outcomesSchema = z
  .object({
    leads: count,
    qualified: count,
    customers: count,
    spend: amount,
    revenue: amount,
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.qualified !== null && (v.leads === null || v.qualified > v.leads))
      ctx.addIssue({
        code: "custom",
        message: "Qualified leads must be a subset of the same lead cohort.",
        path: ["qualified"],
      });
    if (
      v.customers !== null &&
      ((v.qualified !== null && v.customers > v.qualified) ||
        (v.leads !== null && v.customers > v.leads))
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Customers must not exceed the supplied lead or qualified-lead cohort.",
        path: ["customers"],
      });
  });
export const METRICS = {
  qualifiedRate: { label: "Qualified leads / leads", lower: false },
  costPerQualified: { label: "Cost per qualified lead", lower: true },
  winRate: { label: "Customers / qualified leads", lower: false },
  costPerCustomer: { label: "Cost per customer", lower: true },
  revenuePerSpend: { label: "Revenue / spend", lower: false },
} as const;
export type Metric = keyof typeof METRICS;
export const metricSchema = z.enum([
  "qualifiedRate",
  "costPerQualified",
  "winRate",
  "costPerCustomer",
  "revenuePerSpend",
]);
export const planSchema = z
  .object({
    title: text(160),
    scopeDescription: text(1000),
    change: text(2000),
    definition: text(2000),
    dataSource: text(500),
    currency: z.string().regex(/^[A-Z]{3}$/),
    metric: metricSchema,
    targetPct: z.number().finite().min(1).max(500),
    baselinePeriod: periodSchema,
    testPeriod: periodSchema,
    baseline: outcomesSchema,
    maturityDays: z.number().int().min(0).max(365),
    crmMapping: crmMappingSchema.optional(),
    brief: z
      .object({
        observation: text(3000),
        suggestion: text(3000),
        source: text(300),
        current: text(200),
        previous: text(200),
      })
      .strict(),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.crmMapping && p.crmMapping.currency !== p.currency)
      ctx.addIssue({
        code: "custom",
        message: "CRM mapping currency must match the plan currency.",
      });
    if (p.crmMapping && !crmCountUnitMatches(p.crmMapping, p.baseline))
      ctx.addIssue({
        code: "custom",
        message: "Baseline counts differ from the CRM acquisition record unit.",
      });
    if (p.baselinePeriod.end >= p.testPeriod.start)
      ctx.addIssue({
        code: "custom",
        message: "Baseline and test periods must not overlap.",
        path: ["testPeriod"],
      });
    if (days(p.baselinePeriod) !== days(p.testPeriod))
      ctx.addIssue({
        code: "custom",
        message: "Baseline and test periods must have equal duration.",
        path: ["testPeriod"],
      });
    if (metricValue(p.metric, p.baseline) === null)
      ctx.addIssue({
        code: "custom",
        message:
          "Enter the counts or amounts needed for the primary metric; its denominator must be greater than zero.",
        path: ["baseline"],
      });
    if (METRICS[p.metric].lower && p.targetPct > 100)
      ctx.addIssue({
        code: "custom",
        message: "A cost reduction cannot exceed 100%.",
        path: ["targetPct"],
      });
  });
export type Plan = z.infer<typeof planSchema>;
export type Outcomes = z.infer<typeof outcomesSchema>;
export type RecordStatus = "planned" | "running" | "completed" | "stopped";
export interface Experiment {
  id: string;
  version: number;
  status: RecordStatus;
  plan: Plan;
  outcome: Outcomes | null;
  notes: string | null;
  outcomeCrmMapping?: CrmMapping;
  createdAt: string;
  updatedAt: string;
}
export function days(p: { start: string; end: string }) {
  return (Date.parse(p.end) - Date.parse(p.start)) / 86400000 + 1;
}
export function metricValue(metric: Metric, v: Outcomes): number | null {
  const divide = (a: number | null, b: number | null) =>
    a !== null && b !== null && b > 0 ? a / b : null;
  switch (metric) {
    case "qualifiedRate":
      return divide(v.qualified, v.leads);
    case "costPerQualified":
      return divide(v.spend, v.qualified);
    case "winRate":
      return divide(v.customers, v.qualified);
    case "costPerCustomer":
      return divide(v.spend, v.customers);
    case "revenuePerSpend":
      return divide(v.revenue, v.spend);
  }
}
export function earliestReview(plan: Plan) {
  return new Date(
    Date.parse(plan.testPeriod.end + "T00:00Z") +
      (plan.maturityDays + 1) * 86400000,
  )
    .toISOString()
    .slice(0, 10);
}
export function sampleReady(metric: Metric, v: Outcomes) {
  if (metric === "revenuePerSpend") return (v.customers ?? 0) >= 5;
  if (metric === "costPerCustomer") return (v.customers ?? 0) >= 5;
  if (metric === "winRate")
    return (v.qualified ?? 0) >= 20 && (v.customers ?? 0) >= 5;
  return (v.leads ?? 0) >= 20 && (v.qualified ?? 0) >= 5;
}
export function evaluate(plan: Plan, outcome: Outcomes) {
  const before = metricValue(plan.metric, plan.baseline),
    after = metricValue(plan.metric, outcome);
  if (before === null || after === null || before <= 0)
    return {
      label: "No usable comparison baseline",
      changePct: null,
      before,
      after,
    };
  const changePct = (after / before - 1) * 100,
    improvement = METRICS[plan.metric].lower ? -changePct : changePct;
  if (
    !sampleReady(plan.metric, plan.baseline) ||
    !sampleReady(plan.metric, outcome)
  )
    return { label: "Too little outcome evidence", changePct, before, after };
  return {
    label:
      improvement + 1e-9 >= plan.targetPct
        ? "Observed target met"
        : "Observed target not met",
    changePct,
    before,
    after,
  };
}
export function formatMetric(
  metric: Metric,
  value: number | null,
  currency: string,
) {
  if (value === null) return "Unavailable";
  if (metric === "qualifiedRate" || metric === "winRate")
    return `${(value * 100).toFixed(1)}%`;
  if (metric === "revenuePerSpend") return `${value.toFixed(2)}×`;
  return `${currency} ${value.toFixed(2)}`;
}
export const createSchema = z
  .object({ id: z.string().uuid(), scope: scopeSchema, plan: planSchema })
  .strict();
export const patchSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("start"),
      id: text(100),
      version: z.number().int().min(1),
      scope: scopeSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("stop"),
      id: text(100),
      version: z.number().int().min(1),
      scope: scopeSchema,
      notes: text(2000),
    })
    .strict(),
  z
    .object({
      action: z.literal("revise"),
      id: text(100),
      version: z.number().int().min(1),
      scope: scopeSchema,
      plan: planSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("complete"),
      id: text(100),
      version: z.number().int().min(1),
      scope: scopeSchema,
      outcome: outcomesSchema,
      notes: text(2000),
      outcomesFinal: z.literal(true),
      crmMapping: crmMappingSchema.optional(),
    })
    .strict(),
]);

/** A primary-rate target alone cannot establish improved business output. */
export function outcomeWarnings(plan: Plan, outcome: Outcomes): string[] {
  const warnings: string[] = [];
  const compare = (key: keyof Outcomes, label: string) => {
    const a = plan.baseline[key],
      b = outcome[key];
    if (a !== null && b !== null && a > 0 && b / a < 0.8)
      warnings.push(
        `${label} fell by more than 20%. Check the trade-off before expanding, even if the primary target was met.`,
      );
  };
  if (plan.metric === "qualifiedRate" || plan.metric === "costPerQualified")
    compare("qualified", "Qualified-lead volume");
  else compare("customers", "Customer volume");
  compare("revenue", "Recorded revenue");
  if (
    new Date(plan.baselinePeriod.start + "T12:00Z").getUTCDay() !==
    new Date(plan.testPeriod.start + "T12:00Z").getUTCDay()
  )
    warnings.push(
      "These periods start on different weekdays. Their weekday mix may differ; inspect daily results before drawing a conclusion.",
    );
  return warnings;
}

// Legacy manually entered outcomes remain flat; CRM imports carry an explicit contract.
export function readOutcomeRecord(json: string | null): {
  outcome: Outcomes | null;
  outcomeCrmMapping?: CrmMapping;
} {
  if (!json) return { outcome: null };
  const value = JSON.parse(json);
  if (value?.schemaVersion === 2) {
    const parsed = z
      .object({
        schemaVersion: z.literal(2),
        values: outcomesSchema,
        crmMapping: crmMappingSchema,
      })
      .strict()
      .parse(value);
    return { outcome: parsed.values, outcomeCrmMapping: parsed.crmMapping };
  }
  return { outcome: outcomesSchema.parse(value) };
}
