import type {
  CampaignPerformance,
  PerformanceFacts,
  PeriodMetrics,
} from "../performance-monitor/facts";
import { campaignKey } from "../performance-monitor/explorer";

export const outcomeLabels = {
  metaLeads: "Meta form leads",
  websiteLeads: "Website leads",
  purchases: "Purchases",
  linkClicks: "Link clicks",
} as const;
export type Outcome = keyof typeof outcomeLabels;
export type EvidenceRow = {
  id: string;
  name: string;
  current: number | null;
  previous: number | null;
  spend: number;
  previousSpend: number;
  delta: number | null;
};
const known = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;
export function outcomeValue(
  c: CampaignPerformance,
  period: "current" | "previous",
  outcome: Outcome,
): number | null {
  const value = c[period][outcome];
  return known(value) ? value : null;
}
export function availableOutcomes(facts: PerformanceFacts): Outcome[] {
  const available = (Object.keys(outcomeLabels) as Outcome[]).filter((key) =>
    facts.campaigns.some(
      (c) => known(c.current[key]) || known(c.previous[key]),
    ),
  );
  const active = (key: Outcome) =>
    facts.campaigns.some(
      (c) => (c.current[key] ?? 0) > 0 || (c.previous[key] ?? 0) > 0,
    );
  return available.sort((a, b) => Number(active(b)) - Number(active(a)));
}
const ratio = (n: number | null, d: number) =>
  n !== null && d > 0 ? n / d : null;
function traffic(rows: CampaignPerformance[], period: "current" | "previous") {
  const sum = (key: keyof PeriodMetrics) =>
    rows.every((c) => known(c[period][key]))
      ? rows.reduce((n, c) => n + (c[period][key] as number), 0)
      : null;
  const spend = rows.reduce((n, c) => n + c[period].spend, 0),
    impressions = rows.reduce((n, c) => n + c[period].impressions, 0),
    links = sum("linkClicks");
  return {
    cpm:
      ratio(spend, impressions) === null ? null : (spend / impressions) * 1000,
    linkCtr:
      ratio(links, impressions) === null ? null : (links! / impressions) * 100,
    landingPageViews: sum("landingPageViews"),
  };
}
/** Arithmetic attribution only. Counts stay in one explicit event family; missing is never zero. */
export function investigate(
  facts: PerformanceFacts,
  outcome: Outcome,
  ids: string[] | null = null,
) {
  const campaigns = ids
    ? facts.campaigns.filter((c) => ids.includes(campaignKey(c)))
    : facts.campaigns;
  if (
    !campaigns.length ||
    (ids &&
      (campaigns.length !== ids.length || new Set(ids).size !== ids.length))
  )
    throw Error("Choose campaigns from this comparison.");
  const rows: EvidenceRow[] = campaigns.map((c) => {
    const current = outcomeValue(c, "current", outcome),
      previous = outcomeValue(c, "previous", outcome);
    return {
      id: campaignKey(c),
      name: c.name,
      current,
      previous,
      spend: c.current.spend,
      previousSpend: c.previous.spend,
      delta: current !== null && previous !== null ? current - previous : null,
    };
  });
  const complete =
    rows.every((r) => r.current !== null && r.previous !== null) &&
    !facts.metricsWarning;
  const current = complete ? rows.reduce((n, r) => n + r.current!, 0) : null,
    previous = complete ? rows.reduce((n, r) => n + r.previous!, 0) : null;
  const spend = rows.reduce((n, r) => n + r.spend, 0),
    previousSpend = rows.reduce((n, r) => n + r.previousSpend, 0);
  let spending = 0,
    efficiency = 0,
    entryExit = 0;
  for (const r of rows) {
    if (r.delta === null) continue;
    if (r.spend > 0 && r.previousSpend > 0) {
      const a = r.current! / r.spend,
        b = r.previous! / r.previousSpend;
      spending += ((r.spend - r.previousSpend) * (a + b)) / 2;
      efficiency += ((a - b) * (r.spend + r.previousSpend)) / 2;
    } else entryExit += r.delta;
  }
  const increases = rows.reduce((n, r) => n + Math.max(0, r.delta ?? 0), 0),
    decreases = rows.reduce((n, r) => n + Math.max(0, -(r.delta ?? 0)), 0);
  const fmt = (n: number) =>
    n.toLocaleString("en", { maximumFractionDigits: 1 });
  const findings: {
    id: string;
    title: string;
    detail: string;
    campaignIds: string[];
  }[] = [];
  const gain = rows
    .filter((r) => r.delta !== null && r.delta > 0)
    .sort((a, b) => b.delta! - a.delta!)[0];
  const loss = rows
    .filter((r) => r.delta !== null && r.delta < 0)
    .sort((a, b) => a.delta! - b.delta!)[0];
  if (gain)
    findings.push({
      id: "gain",
      title: `${fmt((gain.delta! / increases) * 100)}% of the increases came from one campaign`,
      detail: `${gain.name} added ${fmt(gain.delta!)} ${outcomeLabels[outcome].toLowerCase()} (${fmt(gain.previous!)} → ${fmt(gain.current!)}). This share uses all increases, not the net account change.${!complete ? " Coverage is partial; this finding describes the campaigns with both counts only." : ""}`,
      campaignIds: [gain.id],
    });
  if (loss)
    findings.push({
      id: "loss",
      title:
        increases > 0
          ? decreases > increases
            ? "Campaign losses outweighed the increases"
            : decreases === increases
              ? "Gains and losses cancelled each other out"
              : "Campaign losses offset part of the growth"
          : "Start with the largest source of lost outcomes",
      detail: `${loss.name} recorded ${fmt(-loss.delta!)} fewer outcomes (${fmt(loss.previous!)} → ${fmt(loss.current!)}). Across known campaigns, ${fmt(increases)} increases and ${fmt(decreases)} decreases produced a net ${fmt(increases - decreases)}.${!complete ? " Missing campaign counts are excluded from this partial breakdown." : ""}`,
      campaignIds: [loss.id],
    });
  if (
    complete &&
    current !== null &&
    previous !== null &&
    current > 0 &&
    previous > 0
  ) {
    const costChange = spend / current / (previousSpend / previous) - 1;
    if (Number.isFinite(costChange) && current < previous && costChange < 0)
      findings.push({
        id: "tradeoff",
        title: "Cheaper outcomes came with lower volume",
        detail: `Cost per outcome fell ${fmt(-costChange * 100)}%, but the outcome count fell ${fmt((1 - current / previous) * 100)}%. Review both volume and efficiency before treating this as a business improvement.`,
        campaignIds: rows.map((r) => r.id),
      });
    if (
      previousSpend > 0 &&
      Math.abs(spend / previousSpend - 1) < 0.05 &&
      Math.abs(spending) > Math.max(1, (increases + decreases) * 0.2)
    )
      findings.push({
        id: "allocation",
        title: "Similar total spend hid meaningful budget movements",
        detail: `Total spend moved ${fmt((spend / previousSpend - 1) * 100)}%, while campaign-level spending/allocation accounted for ${fmt(spending)} of the net outcome movement in the arithmetic split. Inspect the campaign rows before attributing the change to better conversion.`,
        campaignIds: rows
          .filter((r) => r.spend !== r.previousSpend)
          .map((r) => r.id),
      });
    const continuing = rows.filter((r) => r.spend > 0 && r.previousSpend > 0),
      improved = continuing.filter(
        (r) => r.current! / r.spend > r.previous! / r.previousSpend + 1e-10,
      );
    if (continuing.length > 1 && improved.length)
      findings.push({
        id: "breadth",
        title: `Results per unit of spend improved in ${improved.length} of ${continuing.length} continuing campaigns`,
        detail: `${improved.length === continuing.length ? "The efficiency movement was broad across the continuing scope." : "The efficiency improvement was not shared by every continuing campaign."} This is an observed ratio, not a verified change in lead quality or causal conversion lift.`,
        campaignIds: improved.map((r) => r.id),
      });
  }
  return {
    version: 1 as const,
    outcome,
    label: outcomeLabels[outcome],
    period: facts.periodA,
    previousPeriod: facts.periodB,
    complete,
    covered: rows.filter((r) => r.delta !== null).length,
    current,
    previous,
    delta: current !== null && previous !== null ? current - previous : null,
    spend,
    previousSpend,
    cost: ratio(spend, current ?? 0),
    previousCost: ratio(previousSpend, previous ?? 0),
    lowVolume:
      current !== null && previous !== null && Math.min(current, previous) < 20,
    decomposition: complete ? { spending, efficiency, entryExit } : null,
    findings: findings.slice(0, 3),
    increases,
    decreases,
    rows: rows.sort(
      (a, b) =>
        Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0) ||
        a.id.localeCompare(b.id),
    ),
    traffic: {
      current: traffic(campaigns, "current"),
      previous: traffic(campaigns, "previous"),
    },
    limitations: [
      ...(!complete
        ? [
            "Some campaign counts are missing or the source reports incomplete metrics. Account-wide outcome totals and decomposition are withheld.",
          ]
        : []),
      ...(current !== null &&
      previous !== null &&
      Math.min(current, previous) < 20
        ? [
            "One period has fewer than 20 outcomes. This is a practical low-volume flag, not a statistical confidence test.",
          ]
        : []),
      "These are attributed platform outcomes, not verified qualified leads or customers.",
      "Spending and efficiency contributions are an arithmetic breakdown, not proof of what caused performance to change.",
      "Attribution settings, tracking changes and lead quality are not verified by this comparison.",
    ],
  };
}
export type InvestigationEvidence = ReturnType<typeof investigate>;
export function nextChecks(
  e: InvestigationEvidence,
): { title: string; reason: string }[] {
  const top = e.rows.find((r) => r.delta !== null && r.delta !== 0);
  return [
    ...(!e.complete
      ? [
          {
            title: "Resolve missing source counts",
            reason:
              "Update the comparison and inspect campaigns with — before judging an account-wide change.",
          },
        ]
      : []),
    ...(top
      ? [
          {
            title: `Inspect ${top.name}`,
            reason:
              "This campaign has the largest absolute outcome movement. Check its ads, targeting and change history before assigning a cause.",
          },
        ]
      : []),
    {
      title:
        e.outcome === "metaLeads"
          ? "Check form completion and lead quality"
          : e.outcome === "websiteLeads"
            ? "Check landing-page and lead quality evidence"
            : e.outcome === "purchases"
              ? "Check purchase value and actual orders"
              : "Check what happens after the click",
      reason:
        "A platform count alone does not establish business value. Verify the next business outcome before changing budget.",
    },
    {
      title: "Change one thing and record it",
      reason:
        "Choose a measurable target, keep the campaign scope fixed, and review a complete, equal-length window. A before/after result is observational.",
    },
  ];
}
