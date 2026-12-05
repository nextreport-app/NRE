import { it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PerformanceDecisionPanel } from "../performance-decision-panel";
import { MetaFunnelPlaybook } from "../meta-funnel-playbook";
import type { PerformanceDecision } from "@/lib/performance-decisions/model";
const decision: PerformanceDecision = {
  id: "1",
  scope: "Sales campaign",
  goal: "Purchases",
  kind: "attention",
  title: "Review the conversion journey",
  observation: "20 purchases versus 40.",
  evidence: [{ label: "Cost per purchase", current: "$50", previous: "$25" }],
  explanation: "A hypothesis, not a proven website fault.",
  checks: ["Validate tracking."],
  experiment: "Test one page improvement.",
  measure: "Compare completed periods.",
  caution: "Not proof of causation.",
  rank: 1000,
};
it("withholds actionable recommendations for stale data", () => {
  const html = renderToStaticMarkup(
    <PerformanceDecisionPanel
      decisions={[decision]}
      contextKey="a"
      fresh={false}
      current="Current"
      previous="Previous"
      source="Meta"
    />,
  );
  expect(html).not.toContain(decision.title);
  expect(html).not.toContain("Copy test brief");
  expect(html).toContain("Refresh the dashboard");
});
it("shows evidence, uncertainty and evaluation before offering a test", () => {
  const html = renderToStaticMarkup(
    <PerformanceDecisionPanel
      decisions={[decision]}
      contextKey="a"
      fresh
      current="Current"
      previous="Previous"
      source="Meta"
    />,
  );
  expect(html).toContain("$50");
  expect(html).toContain("$25");
  expect(html).toContain("Next check");
  expect(html).toContain("How to evaluate");
  expect(html).toContain("not a statistical significance test");
  expect(html).not.toContain("Decision filters");
  expect(html).not.toContain("Save to my test list");
});
it("does not report missing evidence as good performance", () => {
  const html = renderToStaticMarkup(
    <PerformanceDecisionPanel
      decisions={[]}
      contextKey="a"
      fresh
      current="Current"
      previous="Previous"
      source="Meta"
    />,
  );
  expect(html).toContain("does not mean performance is good or bad");
});
it("keeps one decision for every distinct objective open while limiting duplicate-topic clutter", () => {
  const many = Array.from({ length: 8 }, (_, i) => ({
    ...decision,
    id: String(i),
    scope: `Campaign ${i}`,
    goal: i < 7 ? "Purchases" : "Leads",
  }));
  const html = renderToStaticMarkup(
    <PerformanceDecisionPanel
      decisions={many}
      contextKey="a"
      fresh
      current="Current"
      previous="Previous"
      source="Meta"
    />,
  );
  expect(html.match(/<article/g)).toHaveLength(3);
  expect(html).toContain("Leads");
  expect(html).toContain("more insights");
});
it("presents the supplied funnel framework as optional hypotheses, not detected gaps", () => {
  const html = renderToStaticMarkup(<MetaFunnelPlaybook />);
  expect(html).toContain("not a finding");
  expect(html).toContain("30–180-day");
  expect(html).toContain("3–5 ads");
  expect(html).toContain("simpler consolidated structure");
  expect(html).not.toContain('open=""');
});

it("offers persistent experiments only from usable recommendations while keeping history accessible", () => {
  const props = {
    decisions: [decision],
    contextKey: "meta:c:123",
    current: "Current",
    previous: "Previous",
    source: "Meta",
    experimentScope: {
      provider: "meta" as const,
      clientId: "c",
      sourceKey: "123",
    },
  };
  const current = renderToStaticMarkup(
    <PerformanceDecisionPanel {...props} fresh />,
  );
  expect(current).toContain("Plan an experiment");
  expect(current).toContain("Experiments &amp; business outcomes");
  expect(current).toContain("not fetched from a CRM");
  const stale = renderToStaticMarkup(
    <PerformanceDecisionPanel {...props} fresh={false} />,
  );
  expect(stale).not.toContain("Plan an experiment");
  expect(stale).toContain("Experiments &amp; business outcomes");
});

it("removes routine baseline cards while keeping useful measurement checks available", () => {
  const routine = {
    ...decision,
    id: "routine",
    kind: "measurement" as const,
    title: "No strong change warrants a broad reset",
    observation: "Routine unchanged campaign",
  };
  const missing = {
    ...decision,
    id: "missing",
    kind: "measurement" as const,
    title: "Build a dependable baseline",
    observation: "Tracking needs validation",
  };
  const html = renderToStaticMarkup(
    <PerformanceDecisionPanel
      decisions={[decision, routine, missing]}
      contextKey="test"
      fresh
      current="Current"
      previous="Previous"
      source="Meta"
    />,
  );
  expect(html).toContain(decision.observation);
  expect(html).not.toContain(routine.observation);
  expect(html).toContain("Measurement checks (1)");
  expect(html).toContain(missing.observation);
  expect(html).not.toContain("All decisions");
});
