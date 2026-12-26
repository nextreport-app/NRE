import type { MetaReportSelection } from "@/lib/nre/meta-report-content/selection";

/** Standalone creative and breakdown reports use WEEKLY internally, but
 * saveWizardSchedule cannot recreate their selection. */
export function canOfferReportAutomation(
  platform: string,
  reportType: string,
  selection: MetaReportSelection | null,
) {
  return (
    platform === "META" &&
    !selection &&
    ["WEEKLY", "MONTHLY", "DAY_BREAKDOWN", "COMPARISON"].includes(reportType)
  );
}

/** Paused schedules also count: offer management rather than a duplicate setup. */
export function hasReportAutomation(
  reportType: string,
  schedules: {
    settings: { reportType?: string; cadence: string; monthly?: unknown };
  }[],
) {
  return schedules.some(
    ({ settings }) =>
      !settings.monthly &&
      (settings.reportType ??
        (["DAILY", "FORTNIGHTLY"].includes(settings.cadence)
          ? "DAY_BREAKDOWN"
          : settings.cadence)) === reportType,
  );
}
