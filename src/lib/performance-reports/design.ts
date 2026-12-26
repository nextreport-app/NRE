import type { PerformanceReport } from "./model";
import type { DynamicMetricValue } from "../nre/dynamic-metrics";
export const PERFORMANCE_REPORT_DESIGN_VERSION = 5;
export function performanceMetricCards(
  section: PerformanceReport["sections"][number],
): DynamicMetricValue[] {
  return section.rows.map((row) => ({
    key: row[0].toLowerCase().replace(/[^a-z0-9]+/g, "_"),
    label: row[0],
    value: row[1],
    format: row[1]?.includes("%")
      ? "percentage"
      : row[0].toLowerCase().includes("duration")
        ? "duration"
        : "number",
  }));
}

export function performanceMetricIcon(metric: {
  label: string;
}): import("../pptx/metric-icons").MetricIconId {
  const label = metric.label.toLowerCase();
  if (/users|audience/.test(label)) return "reach";
  if (/impressions|page views|duration/.test(label)) return "impressions";
  if (/rate|ctr/.test(label)) return "ctr";
  return "results";
}

/** Shared definitions travel with browser, PPTX and converted Slides exports. */
export function performanceMetricGuide(source: PerformanceReport["source"]) {
  if (source === "unified") return [
    ["Reporting month", "Each saved report covers the same calendar dates in its own reporting time zone."],
    ["Coverage", "Figures reflect the properties and campaign selections in the included reports."],
    ["Attribution", "A person may appear in more than one source. Counts across sources are never added together."],
    ["Results", "Ad results, website key events and search clicks measure different actions. None alone confirms a sale."],
    ["Freshness", "Dates show when each report was saved or checked. Providers may revise historical data."],
  ];
  return source === "ga4"
    ? [
        [
          "GA4",
          "Google Analytics 4, the source of this website activity report.",
        ],
        [
          "Sessions",
          "Visits to your website. A visitor can start more than one session.",
        ],
        [
          "Active users",
          "Distinct users who engaged with your website during the selected period.",
        ],
        [
          "Engagement rate",
          "The percentage of sessions lasting over 10 seconds, recording a key event, or viewing at least two pages or screens.",
        ],
        [
          "Key events",
          "Actions marked as important in your Analytics property; these depend on your tracking setup.",
        ],
        [
          "Percentage points",
          "The difference between two percentages: 60% versus 50% is an increase of 10 percentage points.",
        ],
      ]
    : [
        [
          "GSC",
          "Google Search Console, the source of this organic Google Search report.",
        ],
        ["Clicks", "Clicks from Google Search results to your website."],
        [
          "Impressions",
          "How often a link to your website appeared in Google Search results.",
        ],
        [
          "CTR",
          "Click-through rate: clicks divided by impressions, expressed as a percentage.",
        ],
        [
          "Average position",
          "The average position of your topmost result. A lower number means a higher ranking.",
        ],
        [
          "Percentage points",
          "The difference between two percentages: 5% versus 3% is an increase of 2 percentage points.",
        ],
      ];
}

/** Preserve the full narrative and decimal values while turning it into bounded pointers. */
export function performanceOverviewPoints(summary: string): string[] {
  return summary
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .flatMap((sentence) => {
      const points: string[] = [];
      let chunk = "";
      for (const word of sentence.split(/\s+/)) {
        if (chunk && chunk.length + word.length + 1 > 210) {
          points.push(chunk);
          chunk = "";
        }
        chunk += (chunk ? " " : "") + word;
      }
      if (chunk) points.push(chunk);
      return points;
    });
}
