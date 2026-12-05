import type {
  CampaignPerformance,
  PerformanceFacts,
} from "../performance-monitor/facts";
import { metaDecisions } from "./model";
const known = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0;
function comparable(facts: PerformanceFacts) {
  const { periodA: a, periodB: b } = facts;
  const valid = (s: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s;
  if (![a.startIso, a.endIso, b.startIso, b.endIso].every(valid)) return false;
  const length = (p: typeof a) => Date.parse(p.endIso) - Date.parse(p.startIso);
  return length(a) >= 0 && length(a) === length(b) && b.endIso < a.startIso;
}
export function campaignSummary(
  facts: PerformanceFacts,
  campaign: CampaignPerformance,
  currency: string,
) {
  const { current: a, previous: b } = campaign;
  const periods = comparable(facts);
  const resultsComparable =
    periods && campaign.comparableResults && !campaign.targetMismatch;
  const money = (n: number) =>
    new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(n);
  const number = (n: number) =>
    new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(n);
  const parts: string[] = [];
  if (known(a.results)) {
    let text = `${number(a.results)} ${campaign.objective.toLowerCase()}`;
    if (resultsComparable && known(b.results)) {
      text += ` vs ${number(b.results)} previously`;
      if (b.results > 0) {
        const pct = (a.results / b.results - 1) * 100;
        text +=
          Math.abs(pct) < 0.05
            ? " (unchanged)"
            : ` (${number(Math.abs(pct))}% ${pct > 0 ? "more" : "fewer"})`;
      }
    }
    parts.push(text + ".");
  } else parts.push("Campaign results are unavailable.");
  if (known(a.cpr) && known(a.results) && a.results > 0)
    parts.push(
      `${campaign.costLabel}: ${money(a.cpr)}${resultsComparable && known(b.cpr) && known(b.results) && b.results > 0 ? ` vs ${money(b.cpr)} previously` : ""}.`,
    );
  if (known(a.spend))
    parts.push(
      `Spend: ${money(a.spend)}${periods && known(b.spend) ? ` vs ${money(b.spend)} previously` : ""}.`,
    );
  if (known(a.cpc))
    parts.push(
      `CPC (all clicks): ${money(a.cpc)}${periods && known(b.cpc) ? ` vs ${money(b.cpc)}` : ""}.`,
    );
  if (known(a.ctr))
    parts.push(
      `CTR (all): ${number(a.ctr)}%${periods && known(b.ctr) ? ` vs ${number(b.ctr)}%` : ""}.`,
    );
  if (!resultsComparable)
    parts.push(
      "Result comparisons are unavailable for this goal or date range.",
    );
  const decision = metaDecisions(
    { ...facts, campaigns: [campaign] },
    currency,
  )[0];
  let strategy =
    decision && decision.kind !== "measurement"
      ? `${decision.checks[0] ?? ""} ${decision.experiment}`.trim()
      : null;
  if (
    decision?.title ===
    "Result cost rose—separate auction and conversion effects"
  ) {
    const conversionGoal = /lead|purchase|sale|registration|conversion/i.test(
      campaign.objective,
    );
    strategy = `Compare ads and placements before increasing spend. If click response has weakened, test one new creative; if clicks are steady, ${conversionGoal ? "check the form or landing page" : "review delivery costs and placement mix"}. Compare result volume and ${campaign.costLabel.toLowerCase()} before keeping the change.`;
  }
  return {
    text: parts.join(" "),
    strategy,
    guidance:
      !periods || !resultsComparable
        ? "Confirm the goal, tracking and comparable dates before changing the campaign."
        : decision?.title === "Build a dependable baseline"
          ? "Collect more results and verify tracking before changing the campaign."
          : null,
  };
}
