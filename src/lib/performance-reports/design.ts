import type { PerformanceReport } from "./model";
import type { DynamicMetricValue } from "../nre/dynamic-metrics";
export const PERFORMANCE_REPORT_DESIGN_VERSION = 3;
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
