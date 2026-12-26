import type { PerformanceReportRequest } from "./model";

export function dashboardReportHref(
  clientId: string,
  source: PerformanceReportRequest["source"],
  snapshot: {
    currentPeriod: { startIso: string; endIso: string };
    checkedAt: string;
    days?: number;
    rangeMode?: string;
    rangeKey?: string;
  },
) {
  return `/clients/${encodeURIComponent(clientId)}/reports/performance/new?${new URLSearchParams({ source, start: snapshot.currentPeriod.startIso, end: snapshot.currentPeriod.endIso, checkedAt: snapshot.checkedAt, back: `/performance/${source === "ga4" ? "google-analytics" : "search-console"}?${new URLSearchParams({ client: clientId, period: !snapshot.rangeMode && !snapshot.rangeKey?.includes(":") && [7, 30].includes(snapshot.days ?? 0) ? String(snapshot.days) : "custom", start: snapshot.currentPeriod.startIso, end: snapshot.currentPeriod.endIso })}` })}`;
}
