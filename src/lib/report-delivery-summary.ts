/** Email labels and date ranges must follow the saved report, never today's date. */
export function reportDeliverySummary(report: {
  reportType: string;
  platform?: string;
  summaryJson: string | null;
  weekStart: string | null;
  weekEnd: string | null;
}) {
  const labels: Record<string, string> = {
    WEEKLY: "Weekly",
    MONTHLY:
      report.platform === "UNIFIED" ? "Unified monthly client" : "Monthly",
    HISTORICAL: "Multi-month",
    DAILY: "Single-day",
    DAY_BREAKDOWN: "Daily",
    COMPARISON: "Comparison",
    CREATIVE: "Creative performance",
    BREAKDOWN: "Audience breakdown",
    WEBSITE:
      report.platform === "SEARCH_CONSOLE"
        ? "Search performance"
        : "Website analytics",
    QUARTER: "Quarterly",
    YTD: "Year to date",
  };
  let dateRange =
    report.weekStart && report.weekEnd
      ? `${report.weekStart} - ${report.weekEnd}`
      : "—";
  try {
    const saved = JSON.parse(report.summaryJson ?? "null");
    if (
      saved?.kind === "comparison" &&
      typeof saved.periodALabel === "string" &&
      typeof saved.periodBLabel === "string"
    )
      dateRange = `${saved.periodALabel} vs ${saved.periodBLabel}`;
    else if (
      saved?.kind === "performance" &&
      saved.current?.startIso &&
      saved.current?.endIso
    ) {
      const start = new Date(saved.current.startIso + "T12:00:00Z");
      const end = new Date(saved.current.endIso + "T12:00:00Z");
      const fullMonth =
        start.getUTCDate() === 1 &&
        Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0, 12) ===
          end.getTime();
      dateRange =
        report.platform === "UNIFIED" && fullMonth
          ? new Intl.DateTimeFormat("en-GB", {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            }).format(start)
          : new Intl.DateTimeFormat("en-GB", {
              day: "numeric",
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            }).formatRange(start, end);
    } else if (typeof saved?.cover?.dateRange === "string")
      dateRange = saved.cover.dateRange;
  } catch {
    /* Legacy reports use stored period columns. */
  }
  return { reportType: labels[report.reportType] ?? "Performance", dateRange };
}
