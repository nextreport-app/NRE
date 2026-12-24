export const COMPASS_TOPICS = ["overview", "highlights", "attention", "actions", "explain", "history", "business", "help"] as const;
export type CompassTopic = (typeof COMPASS_TOPICS)[number];
export type Metric = { label: string; current: number | null; previous: number | null; unit?: "money"; outcome?: boolean };
export type Source = {
  id: "meta" | "ga4" | "search" | "crm"; name: string; href: string;
  status: "ready" | "stale" | "missing" | "partial";
  checkedAt: string | null; timezone: string;
  current: { startIso: string; endIso: string } | null;
  previous: { startIso: string; endIso: string } | null;
  note: string; metrics: Metric[];
};
export type DecisionMemory = { id: string; change: string; date: string; status: string; target: string; assessment: string | null };
export type CompassContext = { client: { id: string; name: string; currency: string; timezone: string }; days: 7 | 30; checkedAt: string; sources: Source[]; decisions: DecisionMemory[] };
export type Finding = { id: string; sourceId: Source["id"]; title: string; evidence: string; tone: "positive" | "attention" | "neutral"; meaning?: string; action: string };
export type CompassAnswer = { topic: CompassTopic; method: "guided" | "AI-assisted"; text: string; findings: Finding[]; nextSteps: string[]; limitations: string[]; context: CompassContext };
const valid = (v: number | null) => v !== null && Number.isFinite(v) && v >= 0;
const number = (v: number, unit: Metric["unit"], currency: string) => new Intl.NumberFormat("en", { maximumFractionDigits: 2, ...(unit === "money" ? { style: "currency", currency } : {}) }).format(v);
function describeMovement(current: number, previous: number, change: number | null): string {
  if (previous === 0) {
    const unchanged = current === 0 ? "Unchanged from the previous period. " : "";
    return unchanged + "A percentage change is not defined because the previous value was zero.";
  }
  if (current === previous) return "Unchanged from the previous period.";
  if (change === null) return "Percentage change cannot be calculated reliably for these values.";
  const rounded = Math.abs(change).toFixed(1);
  const magnitude = rounded === "0.0" ? "Less than 0.1%" : `${rounded}%`;
  return `${magnitude} ${current < previous ? "lower" : "higher"} than the previous period.`;
}

/** Interpretation stays tied to the source; higher activity is not proof of better business outcomes. */
function meaning(source: Source, metric: Metric, lowVolume: boolean) {
  if (source.id === "crm") return metric.unit === "money"
    ? "Recorded won value comes from mapped CRM sales milestones. It is not collected cash, profit or proof that Meta caused the sales."
    : "These are recorded CRM outcomes for acquisition cohorts, including unmatched records. They help assess lead quality separately from platform submissions.";
  if (lowVolume) return "This is a small sample. A large percentage movement can come from only a few observations; verify it before changing the campaign.";
  if (source.id === "meta") return metric.unit === "money"
    ? "Spend shows the advertising input. Review the same campaign's outcomes and costs before judging value."
    : "These are platform-reported results. Check lead quality or purchase value separately before treating higher volume as business growth.";
  if (source.id === "ga4") return "Website activity helps identify pages and configured actions to investigate. Sessions and key events alone do not verify sales or qualified leads.";
  return "Search visibility and clicks show organic discovery. They do not establish website conversions or explain the cause of a change.";
}
export function compassFindings(context: CompassContext): Finding[] {
  return context.sources.flatMap(source => source.status !== "ready" ? [] : source.metrics.flatMap<Finding>((metric, index) => {
    const a = metric.current, b = metric.previous;
    if (!valid(a) || (source.id !== "crm" && !valid(b))) return [];
    const current = a!;
    if (source.id === "crm") return [{
      id: `crm:${index}`, sourceId: source.id, title: `${metric.label}: ${number(current, metric.unit, context.client.currency)}`, tone: "neutral" as const,
      evidence: `${number(current, metric.unit, context.client.currency)} recorded for acquisition cohorts ${source.current?.startIso} to ${source.current?.endIso}. Outcomes use the saved waiting period. No comparable prior cohort is available; a trend cannot be calculated.`,
      meaning: meaning(source, metric, false),
      action: "Review campaign matching, qualification and sales milestones in Leads & revenue before changing advertising spend.",
    }];
    const previous = b!;
    const ratio = previous > 0 ? (current / previous - 1) * 100 : null;
    const change = ratio !== null && Number.isFinite(ratio) ? ratio : null;
    const lowVolume = metric.unit !== "money" && Math.min(current, previous) < 20;
    const tone = metric.outcome && current === 0 && previous >= 20 ? "attention" : metric.unit === "money" || lowVolume || change === null || Math.abs(change) < 10 ? "neutral" : change > 0 ? "positive" : "attention";
    const movement = describeMovement(current, previous, change);
    const action = source.id === "meta" ? metric.unit === "money" ? "Review spending alongside the same campaign outcome; spending alone does not establish value." : "Review the contributing campaigns and verify outcome quality before changing budget."
      : source.id === "ga4" ? "Review landing pages and key-event definitions before treating website activity as enquiries or sales."
      : "Inspect search queries and landing pages to understand which searches changed.";
    return [{ id: `${source.id}:${index}`, sourceId: source.id, title: `${metric.label}: ${number(current, metric.unit, context.client.currency)}`, tone,
      evidence: `${number(current, metric.unit, context.client.currency)} in the selected period versus ${number(previous, metric.unit, context.client.currency)} previously. ${movement}${lowVolume ? " Fewer than 20 observations in one period: treat this as a low-volume signal." : ""}${metric.outcome && current === 0 ? " No outcomes were recorded; cost per outcome cannot be calculated with a zero denominator." : ""}`, meaning: meaning(source, metric, lowVolume), action }];
  }));
}
export function guidedTopic(question: string, previous?: CompassTopic): CompassTopic | null {
  const q = question.toLowerCase();
  if (/profit|revenue|cash|forecast|predict|sales|qualified leads?|customers?|business heading|business going|margin|inventory/.test(q)) return "business";
  if (/last change|decision|experiment|recommendation.*help|learn|history/.test(q)) return "history";
  if (/data|stale|refresh|connect|missing|source/.test(q)) return "help";
  if (/why|reason|cause/.test(q)) return "explain";
  if (/improv|next|focus|prioriti|recommend|should|action/.test(q)) return "actions";
  if (/bad|wast|declin|worse|weak|lacking|attention|concern|problem/.test(q)) return "attention";
  if (/working|better|excellent|strong|good|best|highlight|well/.test(q)) return "highlights";
  if (/doing|overview|brief|summary|summari|performance|hello|^hi\b/.test(q)) return "overview";
  if (/more|explain that|tell me/.test(q) && previous) return previous;
  return null;
}
export function answerCompass(context: CompassContext, topic: CompassTopic, method: CompassAnswer["method"] = "guided"): CompassAnswer {
  const all = compassFindings(context), ready = context.sources.filter(s => s.status === "ready");
  const hasCrm = ready.some(s => s.id === "crm" && s.metrics.some(m => valid(m.current)));
  const headings: Record<CompassTopic, string> = {
    overview: `Here is the latest saved performance briefing for ${context.client.name}. I can assess ${ready.length} of ${context.sources.length} sources for this selection.`,
    highlights: "These sources show higher recorded activity. This is not evidence of profitability or lead quality.",
    attention: "These recorded declines deserve a closer look. A decline does not, on its own, establish wasted spend or its cause.",
    actions: "Start with the evidence below, then choose one measurable change and record it in the decision journal.",
    explain: "I can show which recorded measures changed. These snapshots alone cannot establish why they changed; tracking, audience, creative and website changes need separate verification.",
    history: `There are ${context.decisions.length} recent saved decisions for this client's current Meta account. Inspect their evidence and follow-up windows before judging the outcome.`,
    business: hasCrm ? "Here are the recorded CRM outcomes for this selection. These acquisition cohorts use a fixed outcome window and have no comparable prior cohort. I cannot determine profitability, cash flow or future growth from these records." : "I cannot determine profitability, forecast business growth or verify sales from these marketing sources alone. Connect a CRM in Leads & revenue and sync its configured cohort window to include recorded sales evidence. Here is the marketing evidence I can support.",
    help: "Compass reads saved dashboard snapshots without starting a provider sync. Open a source below to connect it, choose matching dates or update its data. I support performance overviews, highlights, concerns, next steps, explanations and saved decisions.",
  };
  let findings = topic === "highlights" ? all.filter(f => f.tone === "positive") : topic === "attention" ? all.filter(f => f.tone === "attention") : topic === "history" || topic === "help" ? [] : topic === "business" && hasCrm ? all.filter(f => f.sourceId === "crm") : all;
  const priority = (a: Finding,b: Finding) => (b.tone === "attention" ? 2 : b.tone === "positive" ? 1 : 0) - (a.tone === "attention" ? 2 : a.tone === "positive" ? 1 : 0);
  findings = context.sources.flatMap(source => findings.filter(f => f.sourceId === source.id).sort(priority).slice(0, topic === "business" && source.id === "crm" ? 4 : 2)).sort(priority).slice(0,8);
  const nextSteps = topic === "help" ? context.sources.filter(s => s.status !== "ready").map(s => `Open ${s.name}: ${s.note}`)
    : findings.filter((f, index) => findings.findIndex(other => other.sourceId === f.sourceId) === index).map(f => f.action);
  const limitations = ["Comparisons describe recorded changes, not causal effects or statistical significance. The 20-observation floor is a practical screening rule.", "Meta outcomes, GA4 key events and Search Console clicks are separate measures; they are never added together.", "Marketing activity alone does not establish qualified leads, revenue or profit."];
  if (ready.some(s => s.metrics.some(m => !valid(m.current) || (s.id !== "crm" && !valid(m.previous))))) limitations.unshift("Some measures have missing current or previous values and are excluded; missing values are not treated as zero.");
  if (hasCrm) limitations.push("CRM counts use their mapped acquisition cohorts and outcome lag. They include unmatched records, are not added to platform results and do not establish profit or collected cash. No prior CRM cohort is available for a growth claim.");
  if (!ready.length) limitations.unshift("No fresh, complete source is available for this selection. Update a dashboard before relying on performance advice.");
  if (new Set(ready.map(s => `${s.current?.startIso}:${s.current?.endIso}:${s.timezone}`)).size > 1) limitations.unshift("Sources cover different dates or timezones. Compare each source with its own previous period; this is not an aligned cross-channel funnel.");
  return { topic, method, text: headings[topic] + (topic === "highlights" && !findings.length ? " No higher-activity signal meets the screening rules in the available data." : topic === "attention" && !findings.length ? " No recorded decline meets the screening rules; that does not prove everything is healthy." : ""), findings, nextSteps, limitations, context };
}
