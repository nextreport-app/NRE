/** Paused schedules also count: offer management rather than a duplicate setup. */
export function hasReportAutomation(reportType: string, schedules: {settings: {reportType?: string; cadence: string}}[]) {
  return schedules.some(({settings}) => (settings.reportType ?? (["DAILY", "FORTNIGHTLY"].includes(settings.cadence) ? "DAY_BREAKDOWN" : settings.cadence)) === reportType);
}
