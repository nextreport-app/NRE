export type CalendarRange = { startIso: string; endIso: string };
export type RangePreset =
  | "today"
  | "yesterday"
  | "last7"
  | "last14"
  | "last30"
  | "thisMonth"
  | "lastMonth"
  | "maximum"
  | "custom";
export const RANGE_PRESETS: { id: RangePreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "last7", label: "Last 7 days" },
  { id: "last14", label: "Last 14 days" },
  { id: "last30", label: "Last 30 days" },
  { id: "thisMonth", label: "This month" },
  { id: "lastMonth", label: "Last month" },
  { id: "maximum", label: "Maximum" },
  { id: "custom", label: "Custom" },
];
export const shiftCalendarDay = (day: string, n: number) =>
  new Date(Date.parse(day + "T12:00:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
export function calendarToday(timezone = "UTC", now = new Date()) {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  return ["year", "month", "day"]
    .map((k) => p.find((p) => p.type === k)!.value)
    .join("-");
}
export function calendarRangeError(
  range: CalendarRange,
  {
    minIso,
    maxIso,
    maxDays,
  }: { minIso?: string; maxIso: string; maxDays: number },
) {
  for (const day of [range.startIso, range.endIso]) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day + "T12:00:00Z").toISOString().slice(0, 10) !== day
    )
      return "Choose valid start and end dates.";
  }
  if (range.startIso > range.endIso)
    return "End date must be on or after the start date.";
  if (range.endIso > maxIso) return `Data is available through ${maxIso}.`;
  if (minIso && range.startIso < minIso)
    return `Available history starts on ${minIso}.`;
  if (
    (Date.parse(range.endIso) - Date.parse(range.startIso)) / 86400000 + 1 >
    maxDays
  )
    return `Choose up to ${maxDays} days.`;
  return "";
}
export function calendarPreset(
  id: Exclude<RangePreset, "custom">,
  {
    today,
    maxIso,
    minIso,
    maxDays,
  }: { today: string; maxIso: string; minIso?: string; maxDays: number },
): CalendarRange {
  let start = maxIso,
    end = maxIso;
  if (id === "today") start = end = today;
  else if (id === "yesterday") start = end = shiftCalendarDay(today, -1);
  else if (id === "thisMonth") {
    start = today.slice(0, 7) + "-01";
    end = maxIso < today ? maxIso : today;
  } else if (id === "lastMonth") {
    end = shiftCalendarDay(today.slice(0, 7) + "-01", -1);
    start = end.slice(0, 7) + "-01";
  } else {
    const days =
      id === "maximum"
        ? maxDays
        : id === "last7"
          ? 7
          : id === "last14"
            ? 14
            : 30;
    start = shiftCalendarDay(end, 1 - days);
    if (id === "maximum" && minIso && start < minIso) start = minIso;
  }
  return { startIso: start, endIso: end };
}
