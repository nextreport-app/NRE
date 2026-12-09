import { afterEach, expect, it, vi } from "vitest";
import {
  loadMetaAnalysis,
  loadMetaDrilldown,
  prepareMetaSections,
} from "../meta-section-preparation";
import { clearPerformanceSession } from "../performance-session-cache";
import { invalidatePerformanceJobs } from "../performance-jobs";
import type { OverviewRow } from "../agency-overview";
const owner = "section-owner",
  checkedAt = "2026-12-09T00:00:00Z";
const body = JSON.stringify({
  kind: "trends",
  campaignIds: null,
  checkedAt,
  selectedPeriodOnly: true,
  dateRange: { start: "2026-12-02", end: "2026-12-08" },
});
const result = {
  kind: "trends",
  sourceCheckedAt: checkedAt,
  fetchedAt: checkedAt,
  periodA: { startIso: "2026-12-02", endIso: "2026-12-08" },
  metrics: [],
  warnings: [],
  current: [],
  previous: [],
};
afterEach(() => {
  clearPerformanceSession(owner);
  invalidatePerformanceJobs(owner);
  vi.unstubAllGlobals();
});
it("shares preparation with the visible section, then reuses the completed result", async () => {
  const fetcher = vi.fn().mockImplementation(async () => Response.json(result));
  vi.stubGlobal("fetch", fetcher);
  await Promise.all([
    loadMetaAnalysis(owner, "client", body),
    loadMetaAnalysis(owner, "client", body),
  ]);
  await loadMetaAnalysis(owner, "client", body);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await loadMetaAnalysis(owner, "client", body, true);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("does not cache a failed or mismatched response as up to date", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ ...result, sourceCheckedAt: "other" }),
    )
    .mockResolvedValueOnce(Response.json(result));
  vi.stubGlobal("fetch", fetcher);
  await expect(loadMetaAnalysis(owner, "client", body)).rejects.toThrow(
    "comparison",
  );
  await loadMetaAnalysis(owner, "client", body);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("isolates owners and selected ranges", async () => {
  const fetcher = vi.fn(async (_url: string, options: RequestInit) => {
    const b = JSON.parse(String(options.body));
    return Response.json({
      ...result,
      periodA: { startIso: b.dateRange.start, endIso: b.dateRange.end },
    });
  });
  vi.stubGlobal("fetch", fetcher);
  await loadMetaAnalysis(owner, "client", body);
  await loadMetaAnalysis(owner + "2", "client", body);
  await loadMetaAnalysis(
    owner,
    "client",
    JSON.stringify({
      ...JSON.parse(body),
      dateRange: { start: "2026-11-09", end: "2026-12-08" },
    }),
  );
  expect(fetcher).toHaveBeenCalledTimes(3);
  clearPerformanceSession(owner + "2");
  invalidatePerformanceJobs(owner + "2");
});
it("reuses selected ad-set data regardless of request key order", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      Response.json({
        sourceCheckedAt: checkedAt,
        campaignId: "123",
        level: "adset",
        entities: [],
      }),
    );
  vi.stubGlobal("fetch", fetcher);
  const request = {
    campaignId: "123",
    level: "adset",
    entityIds: ["456"],
    checkedAt,
    selectedPeriodOnly: true,
  };
  await loadMetaDrilldown(owner, "client", request);
  await loadMetaDrilldown(owner, "client", {
    checkedAt,
    selectedPeriodOnly: true,
    entityIds: ["456"],
    level: "adset",
    campaignId: "123",
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("prepares all three hidden analyses without opening any sections", async () => {
  const posted: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      if (!options?.method) return Response.json({ customization: null });
      const b = JSON.parse(String(options.body));
      posted.push(b.kind);
      return Response.json({
        ...result,
        kind: b.kind,
        periodA: { startIso: b.dateRange.start, endIso: b.dateRange.end },
        buckets: [],
        platforms: [],
        creatives: [],
      });
    }),
  );
  const row = {
    id: "client",
    timezone: "UTC",
    performanceFresh: true,
    performance: {
      checkedAt,
      facts: {
        campaigns: [],
        current: {
          spend: 0,
          impressions: 0,
          clicks: 0,
          results: null,
          cpr: null,
          cpc: null,
          ctr: null,
        },
        previous: {
          spend: 0,
          impressions: 0,
          clicks: 0,
          results: null,
          cpr: null,
          cpc: null,
          ctr: null,
        },
      },
    },
  } as unknown as OverviewRow;
  await prepareMetaSections(owner, "client", [row]);
  expect(posted.sort()).toEqual(["creatives", "placements", "trends"]);
  await prepareMetaSections(owner, "client", [row]);
  expect(posted).toHaveLength(3);
});
