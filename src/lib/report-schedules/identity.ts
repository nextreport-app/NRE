import { createHash } from "node:crypto";
import { localDate, nextScheduledAt, type ScheduleSettings } from "./calendar";

/** The old unique cadence column is a storage slot; actual timing lives in settingsJson. */
export function scheduleCreationId(userId: string, clientId: string, requestId: string) {
  return `s${createHash("sha256").update(JSON.stringify([userId, clientId, requestId])).digest("hex").slice(0, 32)}`;
}

export function sameScheduleTiming(previous: ScheduleSettings, next: ScheduleSettings, now = new Date()) {
  if (previous.time !== next.time || previous.timezone !== next.timezone) return false;
  const expectedAnchor = previous.anchorDate ?? (next.anchorDate ? localDate(nextScheduledAt(previous, now), previous.timezone) : undefined);
  if (expectedAnchor !== next.anchorDate) return false;
  if (!previous.intervalDays && previous.cadence === "WEEKLY" && next.intervalDays === 7) {
    return !!next.anchorDate && previous.weekday === new Date(`${next.anchorDate}T12:00Z`).getUTCDay();
  }
  if (!previous.intervalDays && previous.cadence === "DAILY" && next.intervalDays === 1) return true;
  const timing = (s: ScheduleSettings) => s.intervalDays
    ? ["interval", s.intervalDays]
    : s.cadence === "MONTHLY"
      ? ["monthly", s.monthDay]
      : s.cadence === "WEEKLY" ? ["weekly", s.weekday]
      : s.cadence === "FORTNIGHTLY" ? ["interval", 14] : ["daily"];
  return JSON.stringify(timing(previous)) === JSON.stringify(timing(next));
}
