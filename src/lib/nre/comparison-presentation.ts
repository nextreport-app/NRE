export type ComparisonTone = "positive" | "negative" | "neutral";

/** Direction is numerical; favourability depends on what the metric measures. */
export function comparisonTone(key: string, label: string, percent: number | null): ComparisonTone {
  if (percent === null || !Number.isFinite(percent) || percent === 0) return "neutral";
  const metric = key.toLowerCase();
  if (["spend", "cost", "frequency"].includes(metric)) return "neutral";
  const lowerIsBetter = /^(?:cpr|cpc|cpm|cpa)(?:_|$)|^cost_per_/.test(metric) || /\bcost\s*per\b|\bcpc\b|\bcpm\b|\bcpa\b/i.test(label);
  const higherIsBetter = /_roas$/.test(metric) || /\broas\b|return on ad spend/i.test(label) || /^(?:results|reach|impressions|ctr|clicks|link_clicks|landing_page_views|purchases|leads|website_leads|revenue|purchase_value|roas|registrations|app_installs|conversions)(?:_|$)/.test(metric);
  if (!lowerIsBetter && !higherIsBetter) return "neutral";
  return (lowerIsBetter ? percent < 0 : percent > 0) ? "positive" : "negative";
}

/** Do not round small, real changes into a misleading +0%. */
export function comparisonPercent(percent: number | null): string {
  if (percent === null || !Number.isFinite(percent)) return "N/A";
  if (percent === 0) return "0%";
  const sign = percent > 0 ? "+" : "-";
  const amount = Math.abs(percent);
  return `${sign}${amount < 0.1 ? "<0.1" : amount < 1 ? amount.toFixed(1) : String(Math.round(amount))}%`;
}

export function isComparisonReach(objective: string): boolean {
  return /^(UNIQUE )?REACH$/i.test(objective.trim());
}

/** The web report and slides must interpret the same stored totals.
 * A single campaign carries its own cost unit. Multi-campaign rates were
 * calculated per result and must never be presented as a per-thousand rate. */
export function comparisonUnits(campaigns: readonly { objective: string; costLabel: string }[]) {
  const sameObjective = new Set(campaigns.map(c => c.objective.trim().toUpperCase())).size <= 1;
  const multiple = campaigns.length > 1;
  const overlappingReach = multiple && campaigns.some(c => isComparisonReach(c.objective));
  const perThousand = campaigns.some(c =>
    isComparisonReach(c.objective) || /^IMPRESSIONS$/i.test(c.objective) || /(?:\bCPM\b|1k|1,?000|thousand)/i.test(c.costLabel),
  );
  const comparableResults = sameObjective && !overlappingReach;
  const comparableCost = comparableResults && !(multiple && perThousand);
  return { sameObjective, overlappingReach, perThousand, comparableResults, comparableCost };
}
