import { expect, it } from "vitest";
import { fixture, campaign, mixedObjectiveFixture as mixed } from "./fixture";
import { investigate } from "../analysis";
import {
  outcomeScope,
  relevantOutcomes,
  resultSummary,
  learningPrompts,
} from "../presentation";

it("keeps the Express Text lead campaign separate from unreported lead counts on traffic campaigns", () => {
  const f = mixed(),
    scope = outcomeScope(f, "metaLeads");
  expect(scope.ids).toEqual(["lead"]);
  expect(scope.excluded[0].id).toBe("traffic");
  const e = investigate(f, "metaLeads", scope.ids);
  expect(e.complete).toBe(true);
  expect(e.current).toBe(47);
  expect(e.previous).toBe(30);
  expect(e.cost).toBeCloseTo(7.38, 2);
  expect(e.spend).toBe(346.81);
  expect(f.campaigns[1].current.metaLeads).toBeNull();
  expect(resultSummary(e)).toContain("56.7%");
});
it("switches to the traffic goal without mixing the lead campaign clicks or spend", () => {
  const f = mixed(),
    s = outcomeScope(f, "linkClicks"),
    e = investigate(f, "linkClicks", s.ids);
  expect(s.ids).toEqual(["traffic"]);
  expect(e.current).toBe(403);
  expect(e.previous).toBe(407);
  expect(e.spend).toBe(122.68);
  expect(learningPrompts(e).find((q) => q.id === "quality")?.answer).toContain(
    "108 landing-page views",
  );
  expect(relevantOutcomes(f)).toEqual(["metaLeads", "linkClicks"]);
});
it("retains real missing-data guards when the user explicitly includes other goals", () => {
  const f = mixed(),
    s = outcomeScope(f, "metaLeads", true);
  expect(s.ids).toHaveLength(2);
  expect(investigate(f, "metaLeads", s.ids).complete).toBe(false);
});
it("does not hide a same-goal campaign with missing values or clear a global source warning", () => {
  const f = mixed();
  f.campaigns[1].objective = "META FORM LEADS";
  const s = outcomeScope(f, "metaLeads");
  expect(s.ids).toHaveLength(2);
  expect(investigate(f, "metaLeads", s.ids).current).toBeNull();
  const g = mixed();
  g.metricsWarning = true;
  expect(
    investigate(g, "metaLeads", outcomeScope(g, "metaLeads").ids).complete,
  ).toBe(false);
});
it("preserves explicit non-primary events without pretending that they have a matching primary goal", () => {
  const f = mixed();
  f.campaigns[0].current.purchases = 5;
  expect(relevantOutcomes(f)).toContain("purchases");
  expect(outcomeScope(f, "purchases").ids).toHaveLength(2);
  expect(outcomeScope(f, "purchases").matching).toBe(0);
});
it("handles zero baselines and unchanged results without inventing a percentage", () => {
  const f = fixture();
  f.campaigns = [campaign("1", 5, 0)];
  expect(resultSummary(investigate(f, "metaLeads"))).toContain("none before");
  f.campaigns = [campaign("1", 0, 0)];
  expect(resultSummary(investigate(f, "metaLeads"))).toContain("stayed at 0");
});
