import { reportCalendarYesterday } from "../nre/report-period-selection";

export function websitePeriods(
  days: number,
  timezone: string,
  now = new Date(),
) {
  const end = reportCalendarYesterday(now, timezone),
    shift = (n: number) =>
      new Date(Date.parse(end + "T12:00:00Z") + n * 86400000)
        .toISOString()
        .slice(0, 10);
  return {
    currentPeriod: { startIso: shift(1 - days), endIso: end },
    previousPeriod: { startIso: shift(1 - days * 2), endIso: shift(-days) },
  };
}
