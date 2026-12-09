import { campaignKey } from "../performance-monitor/explorer";
import type { PerformanceFacts } from "../performance-monitor/facts";
import {
  availableOutcomes,
  type Outcome,
  type InvestigationEvidence,
} from "./analysis";
const goals: Record<Outcome, string> = {
  metaLeads: "META FORM LEADS",
  websiteLeads: "WEBSITE LEADS",
  purchases: "PURCHASES",
  linkClicks: "LINK CLICKS",
};
export const costLabels: Record<Outcome, string> = {
  metaLeads: "Cost per lead",
  websiteLeads: "Cost per website lead",
  purchases: "Cost per purchase",
  linkClicks: "Cost per link click",
};
/** Select an explicit campaign scope, never convert another goal's unknown count to zero. */
export function outcomeScope(
  facts: PerformanceFacts,
  outcome: Outcome,
  includeOtherGoals = false,
) {
  const matching = facts.campaigns.filter(
    (c) => c.objective === goals[outcome],
  );
  const campaigns =
    includeOtherGoals || !matching.length ? facts.campaigns : matching;
  const ids = campaigns.map(campaignKey);
  return {
    campaigns,
    ids,
    matching: matching.length,
    excluded: facts.campaigns.filter((c) => !ids.includes(campaignKey(c))),
  };
}
export function relevantOutcomes(facts: PerformanceFacts): Outcome[] {
  const available = availableOutcomes(facts);
  const keys = (Object.keys(goals) as Outcome[]).filter((key) =>
    facts.campaigns.some(
      (c) =>
        c.objective === goals[key] ||
        (c.current[key] ?? 0) > 0 ||
        (c.previous[key] ?? 0) > 0,
    ),
  );
  return keys.sort((a, b) => {
    const ai = available.indexOf(a),
      bi = available.indexOf(b);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
}
const n = (v: number) => v.toLocaleString("en", { maximumFractionDigits: 1 });
const pct = (a: number, b: number) =>
  b > 0 ? `${n(Math.abs(a / b - 1) * 100)}%` : null;
export function resultSummary(e: InvestigationEvidence) {
  if (!e.complete || e.current === null || e.previous === null)
    return "Some selected campaigns do not have both counts yet.";
  if (e.current === e.previous) return `${e.label} stayed at ${n(e.current)}.`;
  if (e.previous === 0)
    return `${n(e.current)} ${e.label.toLowerCase()} were recorded, compared with none before.`;
  return `${e.label} ${e.current > e.previous ? "rose" : "fell"} ${pct(e.current, e.previous)}: ${n(e.previous)} → ${n(e.current)}.`;
}
export function learningPrompts(e: InvestigationEvidence) {
  const questions: {
    id: string;
    title: string;
    answer: string;
    target: "details" | "campaigns";
  }[] = [];
  if (
    e.complete &&
    e.current !== null &&
    e.previous !== null &&
    e.current !== e.previous &&
    e.previousSpend > 0
  ) {
    const spendChange = e.spend / e.previousSpend - 1;
    questions.push({
      id: "spend",
      title: "Was this just a change in spend?",
      answer: `Spend ${Math.abs(spendChange) < 0.001 ? "was unchanged" : `${spendChange > 0 ? "rose" : "fell"} ${n(Math.abs(spendChange) * 100)}%`}. ${resultSummary(e)} Compare both before deciding whether to adjust the budget. The spending breakdown shows how these movements fit together; it cannot prove their cause.`,
      target: "details",
    });
  }
  questions.push(
    e.outcome === "metaLeads" || e.outcome === "websiteLeads"
      ? {
          id: "quality",
          title: "Do more leads mean better leads?",
          answer:
            "Meta counts submissions. Check how many became qualified leads or appointments in each period. More submissions or a lower cost per lead can be encouraging, but lead quality decides whether the improvement is useful.",
          target: "campaigns",
        }
      : e.outcome === "linkClicks"
        ? {
            id: "quality",
            title: "Did the clicks turn into page visits?",
            answer: `${e.current !== null ? `Meta reports ${n(e.current)} link clicks${e.traffic.current.landingPageViews !== null ? ` and ${n(e.traffic.current.landingPageViews)} landing-page views` : ""}. ` : ""}Compare page visits and useful website actions, then check page speed and tracking if the counts look unusual. These are reported counts, not a matched journey for each visitor.`,
            target: "details",
          }
        : {
            id: "quality",
            title: "Did the purchases bring useful revenue?",
            answer:
              "Check actual orders, purchase value and margins. A higher purchase count alone does not show whether the campaign became more profitable.",
            target: "campaigns",
          },
  );
  return questions;
}
