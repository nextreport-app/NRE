import type {
  CampaignPerformance,
  PerformanceFacts,
} from "../performance-monitor/facts";
const known = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0;
function length(p: PerformanceFacts["periodA"]) {
  for (const day of [p.startIso, p.endIso])
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day
    )
      return NaN;
  return (Date.parse(p.endIso) - Date.parse(p.startIso)) / 86400000 + 1;
}
function comparable(f: PerformanceFacts) {
  const a = length(f.periodA),
    b = length(f.periodB);
  return (
    Number.isInteger(a) &&
    a > 0 &&
    a === b &&
    f.periodB.endIso < f.periodA.startIso
  );
}
/** Grounded prose: describe outcomes and efficiency without inventing causes or lead quality. */
export function campaignSummary(
  facts: PerformanceFacts,
  campaign: CampaignPerformance,
  currency: string,
) {
  const { current: a, previous: b } = campaign,
    periods = comparable(facts),
    resultsComparable =
      periods && campaign.comparableResults && !campaign.targetMismatch;
  const money = (n: number) =>
    new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(n);
  const number = (n: number) =>
    new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(n);
  const date = (s: string) =>
    new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(s + "T12:00Z"));
  const days = length(facts.periodA),
    range =
      Number.isInteger(days) && days > 0
        ? `Over the ${days}-day period (${date(facts.periodA.startIso)}–${date(facts.periodA.endIso)})`
        : "During the selected period";
  const goal =
    campaign.objective.toLowerCase() === "meta form leads"
      ? "leads from Meta forms"
      : campaign.objective.toLowerCase();
  const parts: string[] = [];
  if (known(a.results)) {
    let sentence = `${range}, this campaign generated ${number(a.results)} ${goal}`;
    if (resultsComparable && known(b.results)) {
      sentence += ` compared with ${number(b.results)} in the previous ${days} days`;
      if (b.results > 0) {
        const change = (a.results / b.results - 1) * 100;
        sentence +=
          Math.abs(change) < 0.05
            ? ", keeping the volume steady"
            : `, a ${number(Math.abs(change))}% ${change > 0 ? "increase" : "decrease"}`;
      }
    }
    parts.push(sentence + ".");
  } else
    parts.push(
      `${range}, campaign results are unavailable, so the change in outcome volume cannot yet be assessed.`,
    );
  if (known(a.spend)) {
    if (periods && known(b.spend) && b.spend > 0) {
      const change = (a.spend / b.spend - 1) * 100;
      parts.push(
        Math.abs(change) < 3
          ? `Spending was broadly unchanged at ${money(a.spend)}, compared with ${money(b.spend)} previously.`
          : `Spending ${change > 0 ? "rose" : "fell"} from ${money(b.spend)} to ${money(a.spend)} (${number(Math.abs(change))}% ${change > 0 ? "higher" : "lower"}).`,
      );
    } else parts.push(`Total spending was ${money(a.spend)}.`);
  }
  const costLabel = campaign.costLabel.toLowerCase();
  if (known(a.cpr) && known(a.results) && a.results > 0) {
    if (
      resultsComparable &&
      known(b.cpr) &&
      b.cpr > 0 &&
      known(b.results) &&
      b.results > 0
    ) {
      const change = (a.cpr / b.cpr - 1) * 100;
      parts.push(
        Math.abs(change) < 0.05
          ? `The average ${costLabel} stayed at ${money(a.cpr)}.`
          : `The average ${costLabel} ${change < 0 ? "fell" : "rose"} from ${money(b.cpr)} to ${money(a.cpr)}, so each reported result cost ${number(Math.abs(change))}% ${change < 0 ? "less" : "more"} to acquire.`,
      );
    } else parts.push(`The average ${costLabel} was ${money(a.cpr)}.`);
  }
  if (
    periods &&
    known(a.cpc) &&
    known(b.cpc) &&
    b.cpc > 0 &&
    Math.abs(a.cpc - b.cpc) > 0.005
  )
    parts.push(
      `Clicks also became ${a.cpc < b.cpc ? "less" : "more"} expensive, at ${money(a.cpc)} per click compared with ${money(b.cpc)} previously.`,
    );
  if (periods && known(a.ctr) && known(b.ctr) && Math.abs(a.ctr - b.ctr) > 0.05)
    parts.push(
      `The share of impressions that led to a click ${a.ctr < b.ctr ? "fell" : "rose"} from ${number(b.ctr)}% to ${number(a.ctr)}%${resultsComparable && known(a.results) && known(b.results) && a.results > b.results && a.ctr < b.ctr ? ", even as overall result volume increased" : ""}.`,
    );
  if (!resultsComparable)
    parts.push(
      "Result comparisons are unavailable for this goal or date range. Confirm the goal, tracking and comparable dates before drawing conclusions.",
    );
  else if (known(a.results) && a.results === 0)
    parts.push(
      "No results were recorded in this period; verify tracking and delivery before making further changes.",
    );
  else if (known(a.results) && a.results < 5)
    parts.push(
      "The result count is still small, so treat the change as an early indication rather than a dependable trend.",
    );
  else if (/lead|purchase|sale/i.test(campaign.objective))
    parts.push(
      /lead/i.test(campaign.objective)
        ? "These figures describe reported lead volume and cost; lead quality and sales outcomes still need to be reviewed separately."
        : "These are attributed campaign results; they do not establish profit or incremental sales.",
    );
  return {
    text: parts.join(" "),
    strategy: null,
    guidance: !resultsComparable
      ? "Confirm the goal, tracking and comparable dates before changing the campaign."
      : null,
  };
}
