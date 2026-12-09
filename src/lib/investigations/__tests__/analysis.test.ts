import { expect, it } from "vitest";
import { investigate, nextChecks, availableOutcomes } from "../analysis";
import { assessReview, decisionSchema, localDay, reviewPeriod } from "../model";
import { campaign, fixture } from "./fixture";
it("reconciles campaign changes and symmetric contributions without changing the underlying counts", () => {
  const e = investigate(fixture(), "metaLeads");
  expect(e.current).toBe(47);
  expect(e.previous).toBe(30);
  expect(e.delta).toBe(17);
  expect(
    e.decomposition!.spending +
      e.decomposition!.efficiency +
      e.decomposition!.entryExit,
  ).toBeCloseTo(17, 10);
  expect(e.cost).toBeCloseTo(346.81 / 47);
  expect(e.rows[0].delta).toBe(10);
});
it("detects allocation-driven movement even when account spend is unchanged", () => {
  const f = fixture();
  f.campaigns = [campaign("1", 90, 10, 90, 10), campaign("2", 1, 9, 10, 90)];
  const e = investigate(f, "metaLeads");
  expect(e.spend).toBe(e.previousSpend);
  expect(e.decomposition!.spending).toBeCloseTo(72);
  expect(e.decomposition!.efficiency).toBeCloseTo(0);
  expect(e.delta).toBe(72);
});
it("keeps offsetting increases and decreases visible instead of dividing by the net movement", () => {
  const f = fixture();
  f.campaigns = [campaign("1", 120, 20), campaign("2", 10, 100)];
  const e = investigate(f, "metaLeads");
  expect(e.delta).toBe(10);
  expect(e.increases).toBe(100);
  expect(e.decreases).toBe(90);
});
it("does not infer zero from missing metrics or substitute primary results from another objective", () => {
  const f = fixture();
  f.campaigns[1].current.metaLeads = null;
  f.campaigns[1].current.results = 999;
  f.campaigns[1].objective = "PURCHASES";
  const e = investigate(f, "metaLeads");
  expect(e.current).toBeNull();
  expect(e.delta).toBeNull();
  expect(e.decomposition).toBeNull();
  expect(e.covered).toBe(1);
  expect(nextChecks(e)[0].title).toContain("missing");
});
it("keeps genuine zeros, withholds rates at zero denominators, and isolates new campaign effects", () => {
  const f = fixture();
  f.campaigns = [campaign("1", 0, 0), campaign("2", 20, 0, 100, 0)];
  const e = investigate(f, "metaLeads");
  expect(e.complete).toBe(true);
  expect(e.previous).toBe(0);
  expect(e.previousCost).toBeNull();
  expect(e.decomposition!.entryExit).toBe(20);
  expect(e.lowVolume).toBe(true);
});
it("uses ratio-of-sums traffic measures, distinguishes link clicks from all clicks and preserves missing", () => {
  const f = fixture();
  f.campaigns[0].current.impressions = 100;
  f.campaigns[0].current.linkClicks = 10;
  f.campaigns[1].current.impressions = 900;
  f.campaigns[1].current.linkClicks = 18;
  expect(investigate(f, "metaLeads").traffic.current.linkCtr).toBeCloseTo(2.8);
  f.campaigns[1].current.linkClicks = null;
  expect(investigate(f, "metaLeads").traffic.current.linkCtr).toBeNull();
});
it("honors exact campaign scope and rejects removed or duplicate campaign selections", () => {
  expect(investigate(fixture(), "metaLeads", ["2"]).current).toBe(17);
  expect(() => investigate(fixture(), "metaLeads", ["missing"])).toThrow();
  expect(() => investigate(fixture(), "metaLeads", ["1", "1"])).toThrow();
});
it("withholds account claims when the source marks metrics incomplete", () => {
  const f = fixture();
  f.metricsWarning = true;
  const e = investigate(f, "metaLeads");
  expect(e.complete).toBe(false);
  expect(e.current).toBeNull();
});
it("evaluates frozen targets in the correct direction without declaring causal success", () => {
  const before = investigate(fixture(), "metaLeads"),
    f = fixture();
  f.campaigns[0].current.metaLeads = 60;
  const after = investigate(f, "metaLeads");
  const d = {
    change: "Changed the form introduction",
    hypothesis: "A shorter introduction may reduce abandonment",
    success: "lower-cost" as const,
    targetPercent: 15,
  };
  expect(assessReview(before, after, d).state).toBe("target-met");
  expect(assessReview(before, after, d).reason).toContain("not a controlled");
  expect(assessReview(after, before, d).state).toBe("target-not-met");
  f.campaigns[0].current.metaLeads = 0;
  expect(assessReview(before, investigate(f, "metaLeads"), d).state).toBe(
    "inconclusive",
  );
  expect(decisionSchema.safeParse({ ...d, targetPercent: 100 }).success).toBe(
    false,
  );
});
it("anchors review to complete account-local days and a fixed equal-length window", () => {
  expect(localDay("Asia/Calcutta", new Date("2026-12-09T21:00Z"))).toBe(
    "2026-12-10",
  );
  expect(reviewPeriod("2026-12-10", 7)).toEqual({
    startIso: "2026-12-11",
    endIso: "2026-12-17",
  });
});

it("backs observed findings with the exact campaign rows and distinguishes losses from net growth", () => {
  const f = fixture();
  f.campaigns = [campaign("1", 120, 20), campaign("2", 10, 130)];
  const e = investigate(f, "metaLeads");
  expect(e.findings.find((item) => item.id === "gain")?.campaignIds).toEqual([
    "1",
  ]);
  expect(e.findings.find((item) => item.id === "loss")?.title).toContain(
    "outweighed",
  );
  expect(e.findings.find((item) => item.id === "loss")?.campaignIds).toEqual([
    "2",
  ]);
  expect(e.delta).toBe(-20);
});
it("identifies a cost-volume trade-off instead of claiming commercial improvement", () => {
  const f = fixture();
  f.campaigns = [campaign("1", 25, 50, 25, 100)];
  const finding = investigate(f, "metaLeads").findings.find(
    (item) => item.id === "tradeoff",
  );
  expect(finding?.title).toContain("lower volume");
  expect(finding?.detail).toContain("business improvement");
});

it("starts with a measured active outcome instead of an unrelated zero-valued event", () => {
  const f = fixture();
  f.campaigns.forEach((c) => {
    c.current.metaLeads = 0;
    c.previous.metaLeads = 0;
    c.current.purchases = 15;
    c.previous.purchases = 12;
  });
  expect(availableOutcomes(f)[0]).toBe("purchases");
  expect(availableOutcomes(f)).toContain("metaLeads");
});
