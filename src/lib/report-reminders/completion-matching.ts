/** Pure matching helpers shared with client-side reporting controls. */
export const normalizedTaskReportType = (type: string) =>
  type === "DAY_BREAKDOWN" ? "DAILY" : type;
export function matchesReportingRoutine(
  routine: { reportPlatform?: string; reportType?: string },
  report: { platform?: string; reportType?: string },
) {
  return (
    (routine.reportPlatform ?? "META") === report.platform &&
    normalizedTaskReportType(routine.reportType ?? "WEEKLY") ===
      normalizedTaskReportType(report.reportType ?? "")
  );
}
