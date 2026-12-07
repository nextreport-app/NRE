import { expect, it } from "vitest";
import { visibleSocialMetrics, socialBrief } from "../presentation";
import type { SocialMetric, SocialOverview } from "../model";
const metric = (
  key: string,
  a: number | null,
  b: number | null,
): SocialMetric => ({
  key,
  label: key,
  definition: key,
  current: { all: { value: a, series: [] } },
  previous: { all: { value: b, series: [] } },
});
const overview = (metrics: SocialMetric[]) => ({ metrics }) as SocialOverview;
it("keeps confirmed zeros, excludes absent totals and never substitutes combined totals for organic", () => {
  const metrics = [metric("views", 0, 10), metric("reach", null, null)];
  expect(visibleSocialMetrics(metrics, "all").map((m) => m.key)).toEqual([
    "views",
  ]);
  expect(visibleSocialMetrics(metrics, "organic")).toEqual([]);
});
it("separates visibility from engagement and avoids pretending a zero baseline is percentage growth", () => {
  expect(
    socialBrief(
      overview([metric("reach", 120, 100), metric("interactions", 9, 10)]),
      "all",
    )?.title,
  ).toBe("More visibility, fewer interactions");
  expect(
    socialBrief(
      overview([metric("views", 10, 0), metric("interactions", 5, 0)]),
      "all",
    ),
  ).toBeNull();
  expect(
    socialBrief(overview([metric("views", 0, 10)]), "all")?.title,
  ).toContain("decreased 100%");
});
