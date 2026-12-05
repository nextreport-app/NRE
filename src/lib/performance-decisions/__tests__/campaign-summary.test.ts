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
    "160 meta form leads vs 200 previously (20% fewer)",
  );
  expect(result.text).toContain("Cost per lead: $9.23 vs $7.58");
  expect(result.text).toContain("CPC (all clicks): $1.50 vs $1.00");
  expect(result.text).toContain("CTR (all): 2% vs 3%");
  expect(result.text).not.toContain("99,999");
  expect(result.strategy).toBeTruthy();
});
it("does not compare incompatible goal definitions or unequal dates", () => {
  const mismatch = campaignSummary(
    facts,
    { ...campaign, targetMismatch: true },
    "USD",
  );
  expect(mismatch.text).not.toContain("160 meta form leads vs");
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
  expect(result.text).toContain("0 meta form leads");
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
