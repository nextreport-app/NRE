import { expect, it } from "vitest";
import { campaignSummary } from "../campaign-summary";
import type {
  CampaignPerformance,
  PerformanceFacts,
} from "../../performance-monitor/facts";
const current = {
  spend: 1476.03,
  impressions: 10000,
  results: 160,
  cpr: 9.23,
  cpc: 1.5,
  ctr: 2,
  clicks: 200,
};
const previous = {
  ...current,
  spend: 1516.06,
  results: 200,
  cpr: 7.58,
  cpc: 1,
  ctr: 3,
};
const campaign: CampaignPerformance = {
  id: "c",
  name: "Lead campaign",
  objective: "META FORM LEADS",
  costLabel: "Cost per lead",
  current,
  previous,
  comparableResults: true,
  signals: [],
};
const facts: PerformanceFacts = {
  periodA: { startIso: "2026-11-08", endIso: "2026-11-14" },
  periodB: { startIso: "2026-11-01", endIso: "2026-11-07" },
  current,
  previous,
  campaigns: [campaign],
  empty: false,
};
it("summarises only the supplied campaign and pairs cost decline evidence with a focused check", () => {
  const result = campaignSummary(
    {
      ...facts,
      campaigns: [
        campaign,
        { ...campaign, id: "other", current: { ...current, results: 99999 } },
      ],
    },
    campaign,
    "USD",
  );
  expect(result.text).toContain(
    "160 leads from Meta forms compared with 200 in the previous 7 days, a 20% decrease",
  );
  expect(result.text).toContain("cost per lead rose from $7.58 to $9.23");
  expect(result.text).toContain("Clicks also became more expensive, at $1.50 per click compared with $1.00 previously.");
  expect(result.text).toContain("share of impressions that led to a click fell from 3% to 2%");
  expect(result.text).not.toContain("99,999");
  expect(result.strategy).toBeNull();
});
it("does not compare incompatible goal definitions or unequal dates", () => {
  const mismatch = campaignSummary(
    facts,
    { ...campaign, targetMismatch: true },
    "USD",
  );
  expect(mismatch.text).not.toContain("160 leads from Meta forms vs");
  expect(mismatch.strategy).toBeNull();
  expect(mismatch.guidance).toContain("tracking");
  const unequal = campaignSummary(
    { ...facts, periodB: { startIso: "2026-11-01", endIso: "2026-11-05" } },
    campaign,
    "USD",
  );
  expect(unequal.text).not.toContain("vs");
  expect(unequal.strategy).toBeNull();
});
it("preserves zero results without making up a zero cost or missing click metrics", () => {
  const result = campaignSummary(
    facts,
    {
      ...campaign,
      current: { ...current, results: 0, cpr: 0, cpc: null, ctr: null },
    },
    "USD",
  );
  expect(result.text).toContain("0 leads from Meta forms");
  expect(result.text).not.toContain("Cost per lead:");
  expect(result.text).not.toContain("CPC");
  expect(result.text).not.toContain("CTR");
  const missing = campaignSummary(
    facts,
    { ...campaign, current: { ...current, results: null, cpr: null } },
    "USD",
  );
  expect(missing.text).toContain("results are unavailable");
});
it("withholds a strategy for small samples or stable performance", () => {
  expect(
    campaignSummary(
      facts,
      { ...campaign, current: { ...current, results: 2, cpr: 700 } },
      "USD",
    ).strategy,
  ).toBeNull();
  expect(
    campaignSummary(facts, { ...campaign, current: previous }, "USD").strategy,
  ).toBeNull();
});

it("explains the supplied growth example without attributing a cause or dumping metrics",()=>{
 const result=campaignSummary(facts,{...campaign,costLabel:"COST PER LEAD",current:{...current,results:47,spend:346.81,cpr:7.38,cpc:1.10,ctr:2.9},previous:{...previous,results:30,spend:344.57,cpr:11.49,cpc:1.31,ctr:3.2}},"USD");
 expect(result.text).toContain("56.7% increase");expect(result.text).toContain("Spending was broadly unchanged");expect(result.text).toContain("cost per lead fell from $11.49 to $7.38");expect(result.text).toContain("even as overall result volume increased");expect(result.text).not.toContain("COST PER LEAD:");
});
it("uses the chosen range, not an assumed week",()=>{
 const result=campaignSummary({...facts,periodA:{startIso:"2026-11-01",endIso:"2026-11-30"},periodB:{startIso:"2026-10-02",endIso:"2026-10-31"}},campaign,"USD");expect(result.text).toContain("30-day period");expect(result.text).toContain("previous 30 days");
});
