import { decisionPeriods } from "./settings";
export interface InsightDateRange {
  start: string;
  end: string;
}
export function insightPeriods(
  timezone: string,
  range: InsightDateRange,
  now = new Date(),
) {
  return decisionPeriods(
    timezone,
    { performanceCustomStart: range.start, performanceCustomEnd: range.end },
    now,
  );
}
export function insightPreset(
  timezone: string,
  days: 7 | 30,
  now = new Date(),
): InsightDateRange {
  const { periodA } = decisionPeriods(
    timezone,
    { performanceWindowDays: days },
    now,
  );
  return { start: periodA.startIso, end: periodA.endIso };
}
