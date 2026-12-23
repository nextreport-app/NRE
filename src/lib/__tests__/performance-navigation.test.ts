import { expect, it } from "vitest";
import {
  performanceHref,
  readPerformancePeriod,
  safePerformanceHref,
} from "../performance-navigation";
it("preserves client and supported date context, never OAuth or provider parameters", () => {
  const query =
    "client=one%26two&period=custom&start=2026-11-01&end=2026-11-14&code=secret&social_error=oops";
  expect(performanceHref("/performance/social", query)).toBe(
    "/performance/social?client=one%26two&period=custom&start=2026-11-01&end=2026-11-14",
  );
  expect(
    performanceHref(
      "/performance/search-console",
      performanceHref("/performance/social", query).split("?")[1],
    ),
  ).toBe(
    "/performance/search-console?client=one%26two&period=custom&start=2026-11-01&end=2026-11-14",
  );
  expect(performanceHref("/performance/meta-ads", query, "explicit")).toContain(
    "client=explicit",
  );
});
it("accepts only known internal dashboard destinations for remembered links", () => {
  for (const bad of [
    "https://evil.test/performance/social",
    "//evil.test",
    "/performance/not-a-dashboard",
    "/login",
    "javascript:alert(1)",
  ])
    expect(safePerformanceHref(bad)).toBeNull();
  expect(
    safePerformanceHref("/performance/social?period=7&access_token=secret"),
  ).toBe("/performance/social?period=7");
});
it("validates calendar ranges and preserves presets as rolling presets", () => {
  expect(readPerformancePeriod("?period=7")).toEqual({ days: 7 });
  expect(readPerformancePeriod("?period=30")).toEqual({ days: 30 });
  for (const query of [
    "period=90",
    "period=custom&start=2026-02-30&end=2026-03-02",
    "period=custom&start=2026-12-04&end=2026-11-01",
    "period=custom&start=2020-01-01&end=2026-01-01",
  ])
    expect(readPerformancePeriod(query)).toBeNull();
});

it('keeps per-dashboard defaults out of URLs while retaining explicit alternatives',()=>{
 expect(performanceHref('/performance/social','period=30')).toBe('/performance/social');
 expect(performanceHref('/performance/social','period=7')).toBe('/performance/social?period=7');
 expect(performanceHref('/performance/meta-ads','client=one&period=7')).toBe('/performance/meta-ads?client=one');
 expect(performanceHref('/performance/google-analytics','period=30')).toBe('/performance/google-analytics');
 expect(performanceHref('/performance/search-console','period=30')).toBe('/performance/search-console');
});

it("allows the owned revenue dashboard while stripping credential parameters", () => {
 expect(safePerformanceHref("/performance/revenue?client=one&token=secret")).toBe("/performance/revenue?client=one");
 expect(performanceHref("/performance/revenue", "client=one&period=custom&start=2026-11-01&end=2026-11-14")).toBe("/performance/revenue?client=one");
});
