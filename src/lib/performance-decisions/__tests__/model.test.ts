import { describe, it, expect } from "vitest";
import {
  metaDecisions,
  websiteDecisions,
  searchDecisions,
  socialDecisions,
} from "../model";
import type {
  CampaignPerformance,
  PerformanceFacts,
  PeriodMetrics,
} from "../../performance-monitor/facts";
import type { WebsiteSnapshot } from "../../website-dashboard/model";
import type { GscSnapshot } from "../../search-console/model";
import type { SocialOverview } from "../../social/model";
const metrics: PeriodMetrics = {
  spend: 1000,
  impressions: 10000,
  clicks: 300,
  ctr: 3,
  cpc: 3.33,
  results: 40,
  cpr: 25,
  linkClicks: 200,
  landingPageViews: 180,
  roas: 4,
};
const current = { startIso: "2026-11-08", endIso: "2026-11-14" },
  previous = { startIso: "2026-11-01", endIso: "2026-11-07" };
function campaign(
  a: Partial<PeriodMetrics> = {},
  extra: Partial<CampaignPerformance> = {},
): CampaignPerformance {
  return {
    id: "123",
    name: "Sales",
    objective: "purchases",
    costLabel: "Cost per purchase",
    resultAction: "offsite_conversion.fb_pixel_purchase",
    current: { ...metrics, ...a },
    previous: { ...metrics },
    comparableResults: true,
    signals: [],
    ...extra,
  };
}
function facts(c = campaign()): PerformanceFacts {
  return {
    current: { ...metrics },
    previous: { ...metrics },
    periodA: current,
    periodB: previous,
    campaigns: [c],
    empty: false,
  };
}
const get = (c = campaign()) => metaDecisions(facts(c), "USD")[0];
describe("evidence-based Meta next steps", () => {
  it("uses link click ratios, never all-click CTR, to identify weaker response", () => {
    const d = get(campaign({ linkClicks: 100, landingPageViews: 90, ctr: 20 }));
    expect(d.title).toContain("Refresh the message");
    expect(
      d.evidence.some((e) => e.label === "Link CTR" && e.current === "1.0%"),
    ).toBe(true);
    expect(d.explanation).toContain("cannot identify");
  });
  it("checks measurement and the handoff before blaming a landing page", () => {
    const d = get(campaign({ landingPageViews: 100 }));
    expect(d.title).toContain("handoff");
    expect(d.checks.join()).toContain("measurement");
  });
  it("requires an explicit website result before suggesting destination-conversion friction", () => {
    expect(get(campaign({ results: 20, cpr: 50 })).title).toContain(
      "destination",
    );
    expect(
      get(
        campaign(
          { results: 20, cpr: 50 },
          {
            resultAction: "onsite_conversion.lead_grouped",
            objective: "meta form leads",
          },
        ),
      ).title,
    ).not.toContain("destination");
  });
  it("never treats too few or changed outcomes as a scaling opportunity", () => {
    expect(get(campaign({ results: 2, cpr: 5 })).kind).toBe("measurement");
    expect(
      get(campaign({ results: 100, cpr: 10 }, { comparableResults: false }))
        .kind,
    ).toBe("measurement");
    expect(
      get(campaign({ results: 100, cpr: 10 }, { targetMismatch: true })).kind,
    ).toBe("measurement");
  });
  it("flags zero results as a check, not proof of a broken website", () => {
    const d = get(campaign({ results: 0, cpr: null }));
    expect(d.kind).toBe("attention");
    expect(d.observation).toContain("zero");
    expect(d.explanation).toContain("cannot distinguish");
  });
  it("does not confuse spend-driven growth with better unit economics", () => {
    const d = get(campaign({ spend: 2000, results: 60, cpr: 33.33 }));
    expect(d.kind).toBe("attention");
    expect(d.title).not.toContain("expansion");
  });
  it("blocks an expansion narrative when purchase ROAS deteriorates", () => {
    const d = get(campaign({ results: 80, cpr: 12.5, roas: 2 }));
    expect(d.kind).toBe("attention");
    expect(d.title).toContain("revenue");
  });
  it("does not use unreliable value evidence", () => {
    const f = facts(campaign({ results: 80, cpr: 12.5, roas: 2 }));
    f.valueWarning = true;
    expect(metaDecisions(f, "USD")[0].title).not.toContain("revenue");
  });
  it("recognizes controlled improvement without claiming profit or guaranteed scale", () => {
    const d = get(campaign({ results: 60, cpr: 18 }));
    expect(d.kind).toBe("opportunity");
    expect(d.explanation).toContain("does not prove profitability");
  });
  it("honors matching business targets", () => {
    expect(
      get(campaign({}, { target: { objective: "purchases", maxCpr: 20 } }))
        .title,
    ).toContain("target");
  });
  it("retains separate objectives and deterministic ranking", () => {
    const f = facts();
    f.campaigns = [
      campaign(),
      campaign(
        { results: 60, cpr: 18 },
        { id: "456", objective: "leads", resultAction: "lead" },
      ),
    ];
    const d = metaDecisions(f, "USD");
    expect(d).toHaveLength(2);
    expect(d.map((x) => x.goal)).toContain("leads");
  });
  it("refuses unequal or overlapping windows and impossible click denominators", () => {
    expect(
      metaDecisions(
        {
          ...facts(),
          periodB: { startIso: "2026-11-01", endIso: "2026-11-03" },
        },
        "USD",
      ),
    ).toEqual([]);
    expect(metaDecisions({ ...facts(), periodB: current }, "USD")).toEqual([]);
    expect(
      get(campaign({ linkClicks: 20000 })).evidence.some(
        (e) => e.label === "Link CTR",
      ),
    ).toBe(false);
  });
});
it("uses GA4 native session key-event rate rather than event count divided by sessions", () => {
  const s = {
    property: { displayName: "Site" },
    currentPeriod: current,
    previousPeriod: previous,
    current: { sessions: 500, keyEvents: 200, sessionKeyEventRate: 0.1 },
    previous: { sessions: 400, keyEvents: 100, sessionKeyEventRate: 0.2 },
  } as WebsiteSnapshot;
  const d = websiteDecisions(s)[0];
  expect(d.title).toContain("fewer sessions");
  expect(d.evidence.at(-1)).toMatchObject({
    current: "10.0%",
    previous: "20.0%",
  });
  expect(
    websiteDecisions({ ...s, current: { ...s.current, sessions: 10 } }),
  ).toEqual([]);
});
it("interprets lower Search Console position as better and avoids low-sample prescriptions", () => {
  const s = {
    siteUrl: "site",
    currentPeriod: current,
    previousPeriod: previous,
    current: { clicks: 50, impressions: 1000, ctr: 0.05, position: 8 },
    previous: { clicks: 80, impressions: 1000, ctr: 0.08, position: 4 },
  } as GscSnapshot;
  expect(searchDecisions(s)[0].title).toContain("fewer impressions");
  expect(
    searchDecisions({ ...s, current: { ...s.current, clicks: 2 } }),
  ).toEqual([]);
});
it("keeps social activity modes separate and missing metrics unavailable", () => {
  const s = {
    platform: "instagram",
    metrics: [
      {
        key: "reach",
        label: "Reach",
        current: { organic: { value: 300 } },
        previous: { organic: { value: 150 } },
      },
      {
        key: "interactions",
        label: "Interactions",
        current: { organic: { value: 20 } },
        previous: { organic: { value: 20 } },
      },
    ],
  } as SocialOverview;
  expect(socialDecisions(s, "all")).toEqual([]);
  expect(socialDecisions(s, "organic")[0].kind).toBe("attention");
  expect(socialDecisions(s, "organic")[0].checks.join()).toContain("lifetime");
});
