import { expect, it } from "vitest";
import {
  defaultTrendCompanion,
  trailingAverage,
  trendSegments,
  trendStats,
  trendMaximum,
} from "../trend-chart";
import type { AnalysisMetric, AnalysisPoint } from "../analysis";
const primary: AnalysisMetric = {
    key: "results:META FORM LEADS",
    family: "results",
    goal: "META FORM LEADS",
    label: "Meta Form Leads",
  },
  cost: AnalysisMetric = {
    key: "cpr:META FORM LEADS",
    family: "cpr",
    goal: "META FORM LEADS",
    label: "Cost per lead",
    unit: "money",
  },
  spend: AnalysisMetric = {
    key: "spend",
    family: "spend",
    label: "Amount spent",
    unit: "money",
  };
const points: AnalysisPoint[] = [0, 3, null, 9, 12, 15, 18].map((v, i) => ({
  date: `2026-12-0${i + 1}`,
  values: { [primary.key]: v, [cost.key]: i === 0 ? null : 2, spend: 10 },
}));
it("defaults to the matching objective cost and never an unrelated objective", () => {
  const wrong = { ...cost, key: "cpr:PURCHASES", goal: "PURCHASES" };
  expect(
    defaultTrendCompanion(primary, [primary, wrong, cost, spend], points.map(p => ({...p,values:{...p.values,[wrong.key]:999}})))?.key,
  ).toBe(cost.key);
  expect(defaultTrendCompanion({...primary,goal:undefined},[{...primary,goal:undefined},{...cost,goal:undefined}],points)).toBeUndefined();
  expect(defaultTrendCompanion(cost, [primary, cost, spend], points)?.key).toBe(
    primary.key,
  );
  expect(defaultTrendCompanion(primary, [primary, spend], points)?.key).toBe(
    "spend",
  );
});
it("computes trailing averages only after three confirmed consecutive calendar days", () => {
  expect(trailingAverage(points, primary.key)).toEqual([
    null,
    null,
    null,
    null,
    null,
    12,
    15,
  ]);
  const clean = points.map((p, i) => ({ ...p, values: { [primary.key]: i } }));
  expect(trailingAverage(clean, primary.key)[2]).toBe(1);
  clean[1].date = "2026-11-30";
  expect(trailingAverage(clean, primary.key)[2]).toBeNull();
});
it("keeps real zero and reports missing-day coverage without summing rate metrics", () => {
  const stats = trendStats(points, cost)!;
  expect(stats.average).toBe(2);
  expect(stats.known).toBe(6);
  expect(trendStats(points, primary)?.low.value).toBe(0);
  expect(trendMaximum([0, null])).toBe(1);
  expect(trendMaximum([0.03, 0.07])).toBeGreaterThanOrEqual(0.07);
});
it("breaks every plotted series at missing values and skipped dates", () => {
  const groups = trendSegments(
    [0, 2, null, 4, 5],
    ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-06"],
    (i) => i,
    (v) => v,
  );
  expect(groups.map((g) => g.length)).toEqual([2, 1, 1]);
  expect(groups[0][0].y).toBe(0);
});
