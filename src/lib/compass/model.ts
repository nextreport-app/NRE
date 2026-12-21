export const COMPASS_TOPICS = ["overview", "highlights", "attention", "actions", "explain", "history", "business", "help"] as const;
export type CompassTopic = (typeof COMPASS_TOPICS)[number];
export type Metric = { label: string; current: number | null; previous: number | null; unit?: "money"; outcome?: boolean };
export type Source = {
  id: "meta" | "ga4" | "search"; name: string; href: string;
  status: "ready" | "stale" | "missing" | "partial";
  checkedAt: string | null; timezone: string;
  current: { startIso: string; endIso: string } | null;
  previous: { startIso: string; endIso: string } | null;
  note: string; metrics: Metric[];
};
export type DecisionMemory = { id: string; change: string; date: string; status: string; target: string; assessment: string | null };
export type CompassContext = { client: { id: string; name: string; currency: string; timezone: string }; days: 7 | 30; checkedAt: string; sources: Source[]; decisions: DecisionMemory[] };
export type Finding = { id: string; sourceId: Source["id"]; title: string; evidence: string; tone: "positive" | "attention" | "neutral"; action: string };
export type CompassAnswer = { topic: CompassTopic; method: "guided" | "AI-assisted"; text: string; findings: Finding[]; nextSteps: string[]; limitations: string[]; context: CompassContext };
const valid = (v: number | null) => v !== null && Number.isFinite(v) && v >= 0;
const number = (v: number, unit: Metric["unit"], currency: string) => new Intl.NumberFormat("en", { maximumFractionDigits: 2, ...(unit === "money" ? { style: "currency", currency } : {}) }).format(v);
export function compassFindings(context: CompassContext): Finding[] {
  return context.sources.flatMap(source => source.status !== "ready" ? [] : source.metrics.flatMap((metric, index) => {
    const a = metric.current, b = metric.previous;
    if (!valid(a) || !valid(b)) return [];
    const current = a!, previous = b!;
    const ratio = previous > 0 ? (current / previous - 1) * 100 : null;
    const change = ratio !== null && Number.isFinite(ratio) ? ratio : null;
    const lowVolume = metric.unit !== "money" && Math.min(current, previous) < 20;
    const tone = metric.outcome && current === 0 && previous >= 20 ? "attention" : metric.unit === "money" || lowVolume || change === null || Math.abs(change) < 10 ? "neutral" : change > 0 ? "positive" : "attention";
    const movement = change === null ? previous === 0 ? "A percentage change is not defined because the previous value was zero." : "Percentage change cannot be calculated reliably for these values." : `${Math.abs(change).toFixed(1)}% ${change < 0 ? "lower" : "higher"} than the previous period.`;
    const action = source.id === "meta" ? metric.unit === "money" ? "Review spending alongside the same campaign outcome; spending alone does not establish value." : "Review the contributing campaigns and verify outcome quality before changing budget."
      : source.id === "ga4" ? "Review landing pages and key-event definitions before treating website activity as enquiries or sales."
      : "Inspect search queries and landing pages to understand which searches changed.";
    return [{ id: `${source.id}:${index}`, sourceId: source.id, title: `${metric.label}: ${number(current, metric.unit, context.client.currency)}`, tone,
      evidence: `${number(current, metric.unit, context.client.currency)} in the selected period versus ${number(previous, metric.unit, context.client.currency)} previously. ${movement}${lowVolume ? " Fewer than 20 observations in one period: treat this as a low-volume signal." : ""}${metric.outcome && current === 0 ? " No outcomes were recorded; cost per outcome cannot be calculated with a zero denominator." : ""}`, action }];
  }));
}
export function guidedTopic(question: string, previous?: CompassTopic): CompassTopic | null {
  const q = question.toLowerCase();
  if (/profit|revenue|cash|forecast|predict|sales|business heading|business going|margin|inventory/.test(q)) return "business";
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
  const headings: Record<CompassTopic, string> = {
    overview: `Here is the latest saved performance briefing for ${context.client.name}. I can assess ${ready.length} of ${context.sources.length} sources for this selection.`,
    highlights: "These sources show higher recorded activity. This is not evidence of profitability or lead quality.",
    attention: "These recorded declines deserve a closer look. A decline does not, on its own, establish wasted spend or its cause.",
    actions: "Start with the evidence below, then choose one measurable change and record it in the decision journal.",
    explain: "I can show which recorded measures changed. These snapshots alone cannot establish why they changed; tracking, audience, creative and website changes need separate verification.",
    history: `There are ${context.decisions.length} recent saved decisions for this client's current Meta account. Inspect their evidence and follow-up windows before judging the outcome.`,
    business: "I cannot determine profitability, forecast business growth or verify sales from these marketing sources alone. Qualified-lead, CRM, margin and cash-flow evidence is not included in this Compass release. Here is the marketing evidence I can support.",
    help: "Compass reads saved dashboard snapshots without starting a provider sync. Open a source below to connect it, choose matching dates or update its data. I support performance overviews, highlights, concerns, next steps, explanations and saved decisions.",
  };
  let findings = topic === "highlights" ? all.filter(f => f.tone === "positive") : topic === "attention" ? all.filter(f => f.tone === "attention") : topic === "history" || topic === "help" ? [] : all;
  const priority = (a: Finding,b: Finding) => Number(b.tone === "attention") - Number(a.tone === "attention");
  findings = context.sources.flatMap(source => findings.filter(f => f.sourceId === source.id).sort(priority).slice(0,2)).sort(priority).slice(0,6);
  const nextSteps = topic === "help" ? context.sources.filter(s => s.status !== "ready").map(s => `Open ${s.name}: ${s.note}`) : [...new Set(findings.map(f => f.action))].slice(0, 3);
  const limitations = ["Comparisons describe recorded changes, not causal effects or statistical significance. The 20-observation floor is a practical screening rule.", "Meta outcomes, GA4 key events and Search Console clicks are separate measures; they are never added together.", "Marketing activity alone does not establish qualified leads, revenue or profit."];
  if (ready.some(s => s.metrics.some(m => !valid(m.current) || !valid(m.previous)))) limitations.unshift("Some measures have missing current or previous values and are excluded; missing values are not treated as zero.");
  if (!ready.length) limitations.unshift("No fresh, complete source is available for this selection. Update a dashboard before relying on performance advice.");
  if (new Set(ready.map(s => `${s.current?.startIso}:${s.current?.endIso}:${s.timezone}`)).size > 1) limitations.unshift("Sources cover different dates or timezones. Compare each source with its own previous period; this is not an aligned cross-channel funnel.");
  return { topic, method, text: headings[topic] + (topic === "highlights" && !findings.length ? " No higher-activity signal meets the screening rules in the available data." : topic === "attention" && !findings.length ? " No recorded decline meets the screening rules; that does not prove everything is healthy." : ""), findings, nextSteps, limitations, context };
}
