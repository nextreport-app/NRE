import { monthlyTitle, type MonthlySources } from "./monthly-settings";
export const SCHEDULE_CADENCES = [
  "DAILY",
  "WEEKLY",
  "FORTNIGHTLY",
  "MONTHLY",
] as const;
export type ScheduleCadence = (typeof SCHEDULE_CADENCES)[number];
const runLabels: Record<string, string> = {
  READY: "Ready to review",
  APPROVED: "Ready to send",
  FAILED: "Needs attention",
  SENT: "Sent",
};
export function scheduleRunLabel(status: string) {
  return runLabels[status] ?? status.toLowerCase().replaceAll("_", " ");
}
export function cadenceLabel(cadence: string | null) {
  return (
    (
      {
        DAILY: "Daily",
        WEEKLY: "Weekly",
        FORTNIGHTLY: "Fortnightly",
        MONTHLY: "Monthly",
      } as Record<string, string>
    )[cadence ?? ""] ?? "Scheduled"
  );
}
export function scheduledReportType(cadence: ScheduleCadence) {
  return cadence === "WEEKLY" || cadence === "MONTHLY"
    ? cadence
    : "DAY_BREAKDOWN";
}
/** Presentation follows the saved report layout, independently of preparation frequency. */
export function scheduleReportLabel(settings: {
  reportType?: string;
  monthly?: MonthlySources;
  cadence: ScheduleCadence;
}) {
  if (settings.monthly) return monthlyTitle(settings.monthly);
  if (!settings.reportType) return cadenceLabel(settings.cadence);
  const type = settings.reportType;
  return (
    (
      {
        WEEKLY: "Weekly",
        MONTHLY: "Monthly",
        DAY_BREAKDOWN: "Daily tables",
        COMPARISON: "Comparison",
      } as Record<string, string>
    )[type] ?? cadenceLabel(settings.cadence)
  );
}
