import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MetaDailyExplorer } from "../meta-daily-explorer";
import type { AnalysisResponse } from "@/lib/performance-monitor/analysis";
const metric = {
    key: "results:META FORM LEADS",
    family: "results",
    goal: "META FORM LEADS",
    label: "Meta Form Leads",
  },
  cost = {
    key: "cpr:META FORM LEADS",
    family: "cpr",
    goal: "META FORM LEADS",
    label: "Cost per lead",
    unit: "money" as const,
  };
const data: AnalysisResponse = {
  kind: "trends",
  sourceCheckedAt: "2026-12-09T12:00:00Z",
  fetchedAt: "2026-12-09T12:00:00Z",
  periodA: { startIso: "2026-12-02", endIso: "2026-12-08" },
  periodB: { startIso: "2026-11-25", endIso: "2026-12-01" },
  metrics: [metric, cost],
  current: [0, 2, null, 4, 5, 3, 8].map((v, i) => ({
    date: `2026-12-0${i + 2}`,
    values: {
      [metric.key]: v,
      [cost.key]: v === null || v === 0 ? null : 12 / v,
    },
  })),
  warnings: [],
};
it("shows matching volume and cost with explicit independent axes, keyboard help and source table", () => {
  const html = renderToStaticMarkup(
    <MetaDailyExplorer data={data} metric={metric} currency="USD" />,
  );
  expect(html).toContain("Meta Form Leads · left scale");
  expect(html).toContain("Cost per lead · right scale");
  expect(html).toContain("line heights are not directly comparable");
  expect(html).toContain("Arrow keys select days");
  expect(html).toContain("View daily data (7 days)");
  expect(html).toContain("6/7 confirmed days");
  expect(html).not.toContain("Previous period");
  expect(html).not.toContain("NaN");
  expect(html.match(/data-series="primary"/g)).toHaveLength(2);
  expect(html.match(/data-series="secondary"/g)).toHaveLength(2);
});
it("handles a single day and missing-only series without inventing a line", () => {
  const one = {
    ...data,
    current: data.current!.slice(0, 1),
    periodA: { startIso: "2026-12-02", endIso: "2026-12-02" },
  };
  const html = renderToStaticMarkup(
    <MetaDailyExplorer data={one} metric={metric} currency="USD" />,
  );
  expect(html).not.toContain("NaN");
  expect(html).not.toContain("Infinity");
  const empty = {
    ...data,
    current: data.current!.map((p) => ({
      ...p,
      values: { [metric.key]: null, [cost.key]: null },
    })),
  };
  expect(
    renderToStaticMarkup(
      <MetaDailyExplorer data={empty} metric={metric} currency="USD" />,
    ),
  ).toContain("No confirmed meta form leads");
});
