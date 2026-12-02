import { describe, it, expect } from "vitest";
import {
  accountHighlightMetrics,
  campaignHighlightMetrics,
  duplicateAccountTotals,
  campaignComparisonMetrics,
  remainingAccountMetrics,
} from "../dashboard-metrics";
import { signalSummaryLine } from "../summary-line";
import type {
  CampaignPerformance,
  PeriodMetrics,
  PerformanceFacts,
} from "../facts";
const base: PeriodMetrics = {
  spend: 100,
  impressions: 10000,
  clicks: 200,
  cpc: 0.5,
  ctr: 2,
  results: 10,
  cpr: 10,
  landingPageViews: 40,
  linkClicks: 100,
  linkCpc: 1,
};
const campaign = (
  objective = "WEBSITE LEADS",
  costLabel = "Cost per website lead",
  current = base,
  previous = base,
): CampaignPerformance => ({
  id: "1",
  name: "A",
  objective,
  costLabel,
  current,
  previous,
  comparableResults: true,
  signals: [],
});
const facts = (campaigns: CampaignPerformance[]): PerformanceFacts => ({
  periodA: { startIso: "2026-11-17", endIso: "2026-11-23" },
  periodB: { startIso: "2026-11-10", endIso: "2026-11-16" },
  campaigns,
  current: { ...base, spend: 300 },
  previous: { ...base, spend: 200 },
  empty: false,
});
describe("goal-aware account highlights", () => {
  it("shows the requested lead highlights and weights same-goal cost including zero-result spend", () => {
    const cards = accountHighlightMetrics(
      facts([
        campaign(),
        {
          ...campaign("WEBSITE LEADS", "Cost per website lead", {
            ...base,
            spend: 200,
            results: 0,
            cpr: null,
          }),
          id: "2",
        },
      ]),
    );
    expect(cards.map((c) => c.label)).toEqual([
      "Amount spent",
      "Results · Website Leads",
      "Cost Per Website Lead",
      "Landing page views",
    ]);
    expect(cards[1].current).toBe(10);
    expect(cards[2].current).toBe(30);
  });
  it("keeps lead results and click results separate and uses only their own goal spend", () => {
    const cards = accountHighlightMetrics(
      facts([
        campaign(),
        {
          ...campaign("LINK CLICKS", "CPC (cost per link click)", {
            ...base,
            spend: 200,
            results: 400,
            cpr: 0.5,
          }),
          id: "2",
        },
      ]),
    );
    expect(
      cards.find((c) => c.label === "Results · Website Leads")?.current,
    ).toBe(10);
    expect(
      cards.find((c) => c.label === "Cost Per Website Lead")?.current,
    ).toBe(10);
    expect(
      cards.find((c) => c.label === "Results · Link Clicks")?.current,
    ).toBe(400);
    expect(
      cards.find((c) => c.label === "CPC (Cost Per Link Click)")?.current,
    ).toBe(0.5);
  });
  it("does not invent partial sums or sum unique reach across campaigns", () => {
    const cards = accountHighlightMetrics(
      facts([
        campaign(),
        {
          ...campaign("WEBSITE LEADS", "Cost per website lead", {
            ...base,
            results: null,
          }),
          id: "2",
        },
      ]),
    );
    expect(cards[1].current).toBeNull();
    expect(cards[2].current).toBeNull();
    const reach = accountHighlightMetrics(
      facts([
        campaign("REACH", "Cost per 1K reach"),
        { ...campaign("REACH", "Cost per 1K reach"), id: "2", name: "B" },
      ]),
    );
    expect(
      reach.filter((c) => c.key.startsWith("results:")).map((c) => c.label),
    ).toEqual(["Results · Reach · A", "Results · Reach · B"]);
  });
  it("keeps the canonical traffic pack without incidental all-click measures", () => {
    const c = campaign(
      "LINK CLICKS",
      "Cost per click",
      { ...base, results: 100, cpr: 1 },
      { ...base, results: 100, cpr: 1 },
    );
    const metrics = campaignComparisonMetrics(c);
    expect(metrics.filter((m) => m.key === "results")).toHaveLength(1);
    expect(
      metrics.some((m) => m.key === "link_clicks" || m.key === "cpc_link"),
    ).toBe(false);
    expect(metrics.some((m) => m.key === "clicks_all")).toBe(false);
    expect(metrics.some((m) => m.key === "landing_page_views")).toBe(true);
    const changed = { ...c, current: { ...c.current, results: 80, cpr: 1.25 } };
    expect(
      campaignComparisonMetrics(changed).some((m) => m.key === "link_clicks"),
    ).toBe(true);
    const f = facts([c]);
    expect(
      accountHighlightMetrics(f).some(
        (metric) => metric.label === "CPC (cost per link click)",
      ),
    ).toBe(true);
    f.current = { ...c.current };
    f.previous = { ...c.previous };
    expect(
      remainingAccountMetrics(f).some((m) =>
        ["spend", "link_clicks", "cpc_link"].includes(m.key),
      ),
    ).toBe(false);
  });
});
describe("short summary sentences", () => {
  it("explains outcome declines directly rather than repeating technical engine copy", () =>
    expect(
      signalSummaryLine(campaign(), {
        key: "results-down",
        metric: "WEBSITE LEADS",
        tone: "warning",
        change: -70,
        message: "Primary results declined despite broadly maintained spend.",
      }),
    ).toBe("Website Leads declined by 70% compared with the previous period."));
  it("gives a short optional creative suggestion for falling CTR", () =>
    expect(
      signalSummaryLine(campaign(), {
        key: "ctr-down",
        metric: "CTR (all)",
        tone: "warning",
        change: -50,
        message: "technical",
      }),
    ).toBe(
      "CTR (all) declined by 50% compared with the previous period. Consider refreshing the creatives.",
    ));
  it("does not mislabel target comparisons or invent missing percentages", () => {
    expect(
      signalSummaryLine(campaign(), {
        key: "cost-above-target",
        metric: "Cost per result",
        tone: "warning",
        change: 25,
        message: "technical",
      }),
    ).toContain("above the saved target");
    expect(
      signalSummaryLine(campaign(), {
        key: "roas-unavailable",
        metric: "ROAS",
        tone: "warning",
        change: null,
        message: "technical",
      }),
    ).toBe("Purchase ROAS is unavailable for this comparison.");
  });
});

describe("campaign highlights and duplicate account totals", () => {
  it("highlights spend, results, cost and landing page views for lead campaigns", () => {
    expect(campaignHighlightMetrics(campaign()).map((m) => m.key)).toEqual([
      "spend",
      "results",
      "cpr",
      "landing_page_views",
    ]);
  });
  it("uses link clicks for instant forms even when landing-page activity is present", () => {
    const c = campaign("META FORM LEADS", "Cost per lead");
    expect(campaignHighlightMetrics(c).map((m) => m.key)).toEqual([
      "spend",
      "results",
      "cpr",
      "link_clicks",
    ]);
    expect(
      accountHighlightMetrics(facts([c])).some(
        (m) => m.key === "landing_page_views",
      ),
    ).toBe(false);
  });
  it("falls back to CPC then CTR for instant forms without using incidental landing-page views", () => {
    const metrics = { ...base, linkClicks: null };
    const c = campaign("META FORM LEADS", "Cost per lead", metrics, metrics);
    expect(campaignHighlightMetrics(c)[3].key).toBe("cpc_link");
    c.current = c.previous = { ...metrics, linkCpc: null };
    expect(campaignHighlightMetrics(c)[3].key).toBe("ctr");
  });
  it("keeps zero supporting metrics and uses the available period", () => {
    const c = campaign(
      "META FORM LEADS",
      "Cost per lead",
      { ...base, linkClicks: 0 },
      { ...base, linkClicks: null },
    );
    expect(campaignHighlightMetrics(c)[3]).toMatchObject({
      key: "link_clicks",
      current: 0,
      previous: null,
    });
  });
  it("uses purchase funnel metrics from the wizard pack and keeps exactly four highlights", () => {
    const c = campaign(
      "PURCHASES",
      "Cost per purchase",
      { ...base, addToCart: 12, roas: 2 },
      { ...base, addToCart: 10, roas: 1 },
    );
    expect(campaignHighlightMetrics(c).map((m) => m.key)).toEqual([
      "spend",
      "results",
      "cpr",
      "roas",
    ]);
  });
  it("uses landing page views for click goals and link clicks for landing-page goals without duplicating results", () => {
    expect(campaignHighlightMetrics(campaign("LINK CLICKS"))[3].key).toBe(
      "landing_page_views",
    );
    expect(
      campaignHighlightMetrics(campaign("LANDING PAGE VIEWS"))[3].key,
    ).toBe("link_clicks");
  });
  it("highlights goal-specific purchases and ROAS and handles other goals", () => {
    expect(
      campaignHighlightMetrics(
        campaign(
          "PURCHASES",
          "Cost per purchase",
          { ...base, roas: 2 },
          { ...base, roas: 1 },
        ),
      ).map((m) => m.key),
    ).toContain("roas");
    const video = campaignHighlightMetrics(
      campaign("VIDEO VIEWS", "Cost per video view"),
    );
    expect(video.find((m) => m.key === "results")?.label).toBe(
      "Results · Video Views",
    );
    expect(new Set(video.map((m) => m.key)).size).toBe(video.length);
  });
  it("collapses only one campaign with identical account delivery figures in both periods", () => {
    const f = {
      ...facts([campaign()]),
      current: { ...base },
      previous: { ...base },
    };
    expect(duplicateAccountTotals(f)).toBe(true);
    expect(
      duplicateAccountTotals({ ...f, campaigns: [campaign(), campaign()] }),
    ).toBe(false);
    expect(
      duplicateAccountTotals({ ...f, current: { ...base, spend: 101 } }),
    ).toBe(false);
    expect(
      duplicateAccountTotals({ ...f, previous: { ...base, reach: 776 } }),
    ).toBe(false);
    expect(duplicateAccountTotals({ ...f, campaigns: [] })).toBe(false);
  });
});

describe("objective-specific dashboard regressions",()=>{
 it("does not let an undelivered period erase account purchase results and weighted cost",()=>{
  const active=campaign("PURCHASES","Cost per purchase",{...base,purchaseValue:500,roas:5},{...base,spend:200,results:20,purchaseValue:600,roas:3});
  const inactive={...campaign("PURCHASES","Cost per purchase",{...base,spend:0,impressions:0,results:null,cpr:null,purchaseValue:null},{...base,spend:50,results:5,purchaseValue:100}),id:"inactive"};
  const cards=accountHighlightMetrics(facts([active,inactive]));
  expect(cards.find(m=>m.key.startsWith("results:"))).toMatchObject({current:10,previous:25});
  expect(cards.find(m=>m.key.startsWith("cpr:"))).toMatchObject({current:10,previous:10});
  expect(cards.find(m=>m.key==="roas")).toMatchObject({current:5,previous:2.8});
 });
 it("does not invent results when an actively spending campaign is missing evidence",()=>{
  const a=campaign("PURCHASES","Cost per purchase");const b={...a,id:"missing",current:{...base,results:null}};
  expect(accountHighlightMetrics(facts([a,b])).find(m=>m.key.startsWith("results:"))?.current).toBeNull();
 });
 it("includes common delivery and purchase funnel metrics without incidental lead events",()=>{
  const c=campaign("PURCHASES","Cost per purchase",{...base,purchases:10,websiteLeads:2,websiteLeadCost:50,metaLeads:10,metaLeadCost:10,addToCart:20,roas:5},{...base,roas:2});
  const metrics=campaignComparisonMetrics(c);
  expect(metrics.map(m=>m.key).sort()).toEqual(["spend","reach","impressions","results","cpr","frequency","link_clicks","cpc_link","cpm","ctr","conversions_add_to_cart","conversions_checkout","roas","purchase_value","landing_page_views","cost_per_landing_page_view"].sort());
  expect(campaignHighlightMetrics(c)[3].key).toBe("roas");
  expect(remainingAccountMetrics(facts([c])).some(m=>/lead/i.test(m.label))).toBe(false);
 });
 it("keeps mixed-objective result totals separate with their own spend denominators",()=>{
  const cards=accountHighlightMetrics(facts([campaign("PURCHASES","Cost per purchase"),{...campaign("WEBSITE LEADS","Cost per website lead",{...base,spend:300,results:5}),id:"lead"}]));
  expect(cards.filter(m=>m.key.startsWith("results:")).map(m=>m.current)).toEqual([10,5]);
  expect(cards.filter(m=>m.key.startsWith("cpr:")).map(m=>m.current)).toEqual([10,60]);
 });
});
it.each([
 ["META FORM LEADS",["link_clicks","cpc_link"]],
 ["WEBSITE LEADS",["landing_page_views","link_clicks"]],
 ["LINK CLICKS",["landing_page_views","cost_per_landing_page_view"]],
 ["LANDING PAGE VIEWS",["link_clicks","cpc_link"]],
 ["ADD TO CART",["conversions_checkout","purchases"]],
 ["INITIATE CHECKOUT",["conversions_add_to_cart","purchases"]],
] as const)("includes the supporting pair and common delivery for %s",(objective,secondary)=>{
 const rows=campaignComparisonMetrics(campaign(objective));
 expect(rows.map(m=>m.key)).toEqual(expect.arrayContaining(["spend","results","cpr","frequency","cpm","ctr",...secondary]));
 expect(rows.some(m=>m.key === "website_leads" || m.key === "leads")).toBe(false);
});
it('uses purchase-value evidence spend for weighted ROAS and avoids duplicate landing-page results',()=>{
 const c=campaign("PURCHASES","Cost per purchase",{...base,purchaseValue:500,roasSpend:200});
 expect(accountHighlightMetrics(facts([c])).find(m=>m.key==='roas')?.current).toBe(2.5);
 const cards=accountHighlightMetrics(facts([campaign("LANDING PAGE VIEWS","Cost per landing page view")]));
 expect(cards.some(m=>m.key==='landing_page_views')).toBe(false);
 expect(cards.some(m=>m.key==='link_clicks')).toBe(true);
});
it('rates account gains when only a non-delivering period lacks comparability',()=>{
 const active=campaign('PURCHASES','Cost per purchase');
 const idle={...active,id:'idle',comparableResults:false,current:{...base,spend:0,impressions:0,results:null,cpr:null}};
 const cards=accountHighlightMetrics(facts([active,idle]));
 expect(cards.find(m=>m.key.startsWith('results:'))?.comparable).toBe(true);
 expect(cards.find(m=>m.key.startsWith('cpr:'))?.comparable).toBe(true);
 const ambiguous={...active,id:'ambiguous',comparableResults:false};
 expect(accountHighlightMetrics(facts([active,ambiguous])).find(m=>m.key.startsWith('results:'))?.comparable).toBe(false);
});
it('shows common account metrics and purchase value without incidental leads',()=>{
 const f=facts([campaign('PURCHASES','Cost per purchase',{...base,purchaseValue:500},{...base,purchaseValue:100})]);
 const rows=remainingAccountMetrics(f);
 expect(rows.map(m=>m.key)).toEqual(expect.arrayContaining(['impressions','reach','frequency','link_clicks','cpc_link','cpm','ctr','purchase_value','conversions_checkout','conversions_add_to_cart','landing_page_views','cost_per_landing_page_view']));
 expect(rows.find(m=>m.key==='purchase_value')).toMatchObject({current:500,previous:100});
 expect(rows.some(m=>/lead/i.test(m.label))).toBe(false);
});
