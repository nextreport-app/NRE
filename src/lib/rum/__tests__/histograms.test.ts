import { describe, expect, it } from "vitest";
import { countReadings, DAY, parseSample, percentiles, summarize, type Counter } from "../histograms";
import { pageGroup, type Sample } from "../pages";

const sample: Sample = { page: "ga4", device: "mobile", check: false, readings: { TTFB: 124, CLS: 0, load: 3020 } };
describe("site speed privacy boundary", () => {
  it.each([
    ["/", "home"], ["/pricing?utm_campaign=private", "pricing"],
    ["/performance/google-analytics", "portfolio"],
    ["/performance/google-analytics?client=secret", "ga4"],
    ["/performance/google-analytics?contextClient=secret", "ga4"],
    ["/r/secret", null], ["/admin/performance", null], ["/clients/id", null],
    ["/reports/automation/client", null], ["/login", null], ["/api/website-overview", null],
  ])("uses an exact page allowlist for %s", (path, expected) => {
    expect(pageGroup(new URL(path, "https://example.test"))).toBe(expected);
  });
  it("accepts zero measurements and caps inputs at the boundary", () => {
    expect(parseSample(sample)).toEqual(sample);
    for (const readings of [{}, [], { url: 10 }, { document: 10 }, { load: -1 }, { LCP: 301000 },
      { CLS: 0.3 }, { tasks: 101 }, { INP: "123" }, { INP: Infinity }, { body: "x" }]) {
      expect(parseSample({ ...sample, readings })).toBeNull();
    }
    for (const diff of [{ page: "constructor" }, { page: "__proto__" }, { page: ["ga4"] }, { device: 1 },
      { check: "false" }, { page: "pricing", readings: { ready: 5 } }, { href: "https://example.test" }]) {
      expect(parseSample({ ...sample, ...diff })).toBeNull();
    }
  });
});
describe("bounded speed distributions", () => {
  const now = Date.UTC(2026, 0, 1, 12);
  const filter = { page: "ga4" as const, days: 7 as const, check: false };
  it("weights percentile ranks by count, keeps exact threshold edges and distinguishes missing from zero", () => {
    expect(percentiles(new Map([[200, 75], [250, 19], [400, 6]]))).toEqual({ count: 100, p50: 200, p75: 200, p95: 400 });
    expect(percentiles(new Map()).p75).toBeNull();
    expect(percentiles(new Map([[0, 1]])).p75).toBe(0);
  });
  it("separates releases, devices, test samples, pages and adjacent UTC windows", () => {
    const rows = new Map<string, Counter>();
    countReadings(rows, sample, "a", now);
    countReadings(rows, sample, "a", now);
    countReadings(rows, sample, "b", now - DAY * 6);
    countReadings(rows, sample, "b", now - DAY * 7);
    countReadings(rows, sample, "b", now - DAY * 14);
    countReadings(rows, { ...sample, device: "desktop" }, "a", now);
    countReadings(rows, { ...sample, check: true }, "b", now);
    countReadings(rows, { ...sample, page: "pricing" }, "a", now);
    const all = Array.from(rows.values());
    expect(all[0].expiresAt.getTime()).toBe(Date.UTC(2026, 0, 29));
    const summary = summarize(all, filter, now);
    expect(summary.get("mobile", "TTFB")).toMatchObject({ count: 3, p75: 125 });
    expect(summary.get("mobile", "CLS").p75).toBe(0);
    expect(summary.get("mobile", "load", true).count).toBe(1);
    expect(summary.get("desktop", "TTFB").count).toBe(1);
    expect(summarize(all, { ...filter, release: "a" }, now).get("mobile", "TTFB").count).toBe(2);
    expect(summarize(all, { ...filter, check: true }, now).get("mobile", "TTFB").count).toBe(1);
  });
});
