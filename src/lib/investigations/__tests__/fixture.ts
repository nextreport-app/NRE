import type {
  CampaignPerformance,
  PerformanceFacts,
  PeriodMetrics,
} from "../../performance-monitor/facts";
export const metrics = (
  spend: number,
  metaLeads: number | null,
): PeriodMetrics => ({
  spend,
  metaLeads,
  websiteLeads: 0,
  purchases: 0,
  impressions: 10000,
  clicks: 100,
  ctr: 1,
  cpc: spend / 100,
  results: metaLeads,
  cpr: metaLeads ? spend / metaLeads : null,
  linkClicks: 80,
  landingPageViews: 60,
});
export const campaign = (
  id: string,
  a: number | null,
  b: number | null,
  spend = 100,
  previousSpend = 100,
): CampaignPerformance => ({
  id,
  name: `Campaign ${id}`,
  objective: "META FORM LEADS",
  costLabel: "Cost per lead",
  current: metrics(spend, a),
  previous: metrics(previousSpend, b),
  comparableResults: true,
  signals: [],
});
export function fixture(): PerformanceFacts {
  return {
    periodA: { startIso: "2026-12-03", endIso: "2026-12-09" },
    periodB: { startIso: "2026-11-26", endIso: "2026-12-02" },
    campaigns: [
      campaign("1", 30, 20, 200, 200),
      campaign("2", 17, 10, 146.81, 144.57),
    ],
    current: metrics(346.81, 47),
    previous: metrics(344.57, 30),
    empty: false,
  };
}

export function mixedObjectiveFixture() {
  const f = fixture();
  f.campaigns = [
    campaign("lead", 47, 30, 346.81, 344.57),
    {
      ...campaign("traffic", null, null, 122.68, 136.56),
      objective: "LINK CLICKS",
      current: {
        ...campaign("x", null, null).current,
        spend: 122.68,
        linkClicks: 403,
        landingPageViews: 108,
      },
      previous: {
        ...campaign("x", null, null).previous,
        spend: 136.56,
        linkClicks: 407,
        landingPageViews: 90,
      },
    },
  ];
  f.current = metrics(469.49, null);
  f.previous = metrics(481.13, null);
  return f;
}
