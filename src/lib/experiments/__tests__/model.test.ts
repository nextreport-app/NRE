import { describe, it, expect } from "vitest";
import {
  planSchema,
  outcomesSchema,
  evaluate,
  earliestReview,
  metricValue,
  scopeSchema,
  outcomeWarnings,
} from "../model";
import { plan, baseline } from "./fixture";
describe("experiment plans and cohorts", () => {
  it("validates equal non-overlapping calendar windows and real dates", () => {
    expect(planSchema.safeParse(plan).success).toBe(true);
    for (const testPeriod of [
      { start: "2026-11-07", end: "2026-11-13" },
      { start: "2026-11-15", end: "2026-11-20" },
      { start: "2026-02-30", end: "2026-03-08" },
    ])
      expect(planSchema.safeParse({ ...plan, testPeriod }).success).toBe(false);
  });
  it("rejects invalid cohort counts, negative values and fractional people", () => {
    for (const value of [
      { ...baseline, qualified: 101 },
      { ...baseline, customers: 26 },
      { ...baseline, leads: 1.5 },
      { ...baseline, spend: -1 },
      { ...baseline, revenue: 1.001 },
      { ...baseline, spend: Infinity },
    ])
      expect(outcomesSchema.safeParse(value).success).toBe(false);
  });
  it("keeps unknown values distinct from zero", () => {
    expect(
      outcomesSchema.parse({ ...baseline, revenue: null }).revenue,
    ).toBeNull();
    expect(
      metricValue("revenuePerSpend", { ...baseline, spend: 0 }),
    ).toBeNull();
    expect(metricValue("qualifiedRate", { ...baseline, qualified: 0 })).toBe(0);
  });
  it("allows ecommerce customer cohorts without inventing leads", () => {
    const purchase = {
      leads: null,
      qualified: null,
      customers: 10,
      spend: 1000,
      revenue: 3000,
    };
    expect(outcomesSchema.safeParse(purchase).success).toBe(true);
    expect(
      evaluate(
        { ...plan, metric: "revenuePerSpend", baseline: purchase },
        { ...purchase, revenue: 3500 },
      ).label,
    ).toBe("Observed target met");
  });
  it("requires metric inputs and sensible reduction targets", () => {
    expect(
      planSchema.safeParse({ ...plan, baseline: { ...baseline, leads: null } })
        .success,
    ).toBe(false);
    expect(
      planSchema.safeParse({
        ...plan,
        metric: "costPerQualified",
        targetPct: 101,
      }).success,
    ).toBe(false);
  });
  it("respects the end of the final day plus the full outcome lag", () => {
    expect(earliestReview(plan)).toBe("2026-11-29");
    expect(earliestReview({ ...plan, maturityDays: 0 })).toBe("2026-11-22");
  });
  it("isolates provider, client, property and social mode scopes", () => {
    expect(
      scopeSchema.safeParse({
        provider: "meta",
        clientId: "c",
        sourceKey: "123",
      }).success,
    ).toBe(true);
    expect(
      scopeSchema.safeParse({
        provider: "social",
        propertyId: "p",
        sourceKey: "instagram:organic",
      }).success,
    ).toBe(true);
    expect(
      scopeSchema.safeParse({
        provider: "social",
        propertyId: "p",
        clientId: "c",
        sourceKey: "instagram:organic",
      }).success,
    ).toBe(false);
  });
});
describe("observed outcome assessment", () => {
  it("measures relative improvement and the declared direction", () => {
    expect(
      evaluate(plan, { ...baseline, qualified: 30 }).changePct,
    ).toBeCloseTo(20);
    expect(evaluate(plan, { ...baseline, qualified: 30 })).toMatchObject({
      label: "Observed target met",
      before: 0.25,
      after: 0.3,
    });
    expect(
      evaluate(
        { ...plan, metric: "costPerQualified" },
        { ...baseline, spend: 800 },
      ),
    ).toMatchObject({ label: "Observed target met", before: 40, after: 32 });
  });
  it("does not declare a target met with a weak sample", () => {
    expect(
      evaluate(plan, { ...baseline, leads: 10, qualified: 5, customers: 1 })
        .label,
    ).toBe("Too little outcome evidence");
  });
  it("does not divide by a zero baseline or treat it as infinite improvement", () => {
    expect(
      evaluate(
        { ...plan, baseline: { ...baseline, qualified: 0, customers: 0 } },
        baseline,
      ).label,
    ).toBe("No usable comparison baseline");
  });
  it("does not mistake a larger spend for better revenue efficiency", () => {
    expect(
      evaluate(
        { ...plan, metric: "revenuePerSpend" },
        { ...baseline, spend: 2000, revenue: 3000 },
      ).label,
    ).toBe("Observed target not met");
  });
  it("does not combine platform-reported conversions with business outcomes", () => {
    expect(
      planSchema.safeParse({
        ...plan,
        baseline: { ...baseline, metaConversions: 10 },
      }).success,
    ).toBe(false);
  });
});

it("flags volume and revenue trade-offs even when a rate target improves", () => {
  expect(
    outcomeWarnings(plan, {
      ...baseline,
      leads: 30,
      qualified: 15,
      customers: 5,
      revenue: 1000,
    }).join(" "),
  ).toContain("Qualified-lead volume");
  expect(
    outcomeWarnings(plan, { ...baseline, revenue: 1000 }).join(" "),
  ).toContain("Recorded revenue");
});
