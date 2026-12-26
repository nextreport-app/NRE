import { reminderStatus, type ReminderTiming } from "../report-reminders/model";
export const DESK_BUCKETS = [
  "overdue",
  "today",
  "tomorrow",
  "upcoming",
  "paused",
  "unconfigured",
] as const;
export type DeskBucket = (typeof DESK_BUCKETS)[number];
export function taskBucket(
  r: ReminderTiming | null,
  now = new Date(),
): DeskBucket {
  if (!r) return "unconfigured";
  const { state, days } = reminderStatus(r, now);
  return state === "paused"
    ? "paused"
    : state === "overdue"
      ? "overdue"
      : state === "today"
        ? "today"
        : days === 1 ? "tomorrow" : "upcoming";
}
export function taskDueLabel(r: ReminderTiming, now = new Date()) {
  const { days } = reminderStatus(r, now);
  if (!r.enabled) return "Paused";
  if (days === 0) return "Today";
  if (days === -1) return "Yesterday · Overdue";
  if (days === 1) return "Tomorrow";
  const date = new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: r.timezone,
  }).format(new Date(r.nextDueAt));
  return days < 0 ? `${date} · ${-days} days overdue` : date;
}
export function taskCadence(r: ReminderTiming) {
  switch (r.cadence) {
    case "ONCE":
      return "One time";
    case "MONTHLY_FIXED":
      return `Monthly · day ${r.monthDay}`;
    case "MONTHLY":
      return "Every calendar month after sending";
    default:
      return `Every ${r.cadence === "WEEKLY" ? 7 : r.cadence === "FORTNIGHTLY" ? 14 : r.intervalDays} days`;
  }
}
export const sourceLabel = (source: string) =>
  ({
    META: "Meta Ads",
    GOOGLE: "Google Ads",
    TIKTOK: "TikTok Ads",
    GA4: "Google Analytics 4",
    SEARCH_CONSOLE: "Search Console",
  })[source] ?? source;
