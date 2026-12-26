import { monthlySourcesSchema } from "./monthly-settings";
import { scheduledWizardOptionsSchema } from "./wizard-options";
import { SCHEDULE_CADENCES } from "./cadence";
import { z } from "zod";
import { getCalendarDateInTimezone } from "../nre/dates";
import { previousCompleteMonth } from "../nre/report-period-selection";
export const scheduleSettingsSchema = z
  .object({
    cadence: z.enum(SCHEDULE_CADENCES),
    monthly: monthlySourcesSchema.optional(),
    intervalDays: z.number().int().min(1).max(31).optional(),
    reportDays: z.number().int().min(1).max(31).optional(),
    monthsBack: z.union([z.literal(1), z.literal(2)]).optional(),
    reportType: z
      .enum(["WEEKLY", "MONTHLY", "DAY_BREAKDOWN", "COMPARISON"])
      .optional(),
    anchorDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(
        (value) =>
          Number.isFinite(Date.parse(value + "T12:00:00Z")) &&
          new Date(value + "T12:00:00Z").toISOString().slice(0, 10) === value,
        "Choose a valid anchor date.",
      )
      .optional(),
    weekday: z.number().int().min(0).max(6).default(1),
    monthDay: z.number().int().min(1).max(31).default(1),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    timezone: z.string().refine((value) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, "Choose a valid timezone"),
    campaignNames: z
      .array(z.string().trim().min(1).max(250))
      .max(100)
      .default([]),
    showBudget: z.boolean().default(false),
    includePreviousMonthComparison: z.boolean().default(false),
    wizardOptions: scheduledWizardOptionsSchema.optional(),
    recipients: z
      .array(z.string().trim().toLowerCase().email())
      .min(1)
      .max(5)
      .transform((values) => [...new Set(values)]),
  })
  .refine(
    (s) =>
      !s.monthly ||
      (s.cadence === "MONTHLY" &&
        s.reportType === "MONTHLY" &&
        !s.anchorDate &&
        !s.intervalDays &&
        !s.reportDays &&
        !s.campaignNames.length &&
        !s.wizardOptions &&
        !s.showBudget &&
        !s.includePreviousMonthComparison),
    {
      message: "Choose a calendar month without Meta wizard options.",
      path: ["monthly"],
    },
  )
  .refine(
    (settings) =>
      settings.monthsBack === undefined ||
      (settings.cadence === "MONTHLY" &&
        (!settings.reportType || settings.reportType === "MONTHLY") &&
        !settings.intervalDays &&
        !settings.reportDays),
    {
      message:
        "Choose a calendar month only for monthly reports that repeat every calendar month.",
      path: ["monthsBack"],
    },
  )
  .refine(
    (settings) =>
      (!settings.intervalDays && settings.cadence !== "FORTNIGHTLY") ||
      !!settings.anchorDate,
    {
      message: "Choose the first preparation date for a fortnightly schedule.",
      path: ["anchorDate"],
    },
  )
  .refine(
    (settings) =>
      !["DAILY", "FORTNIGHTLY"].includes(settings.cadence) ||
      !settings.showBudget,
    {
      message:
        "Daily and fortnightly table reports do not include cover budget pacing.",
      path: ["showBudget"],
    },
  );
// Independent input surface. Existing Meta setup endpoints cannot bind or replace these schedules.
export const monthlySetupSchema = z
  .object({
    action: z.literal("saveMonthly"),
    requestId: z.string().uuid(),
    scheduleId: z.string().min(1).optional(),
    expectedUpdatedAt: z.iso.datetime().optional(),
    reviewed: z.literal(true),
    settings: scheduleSettingsSchema.refine((s) => !!s.monthly),
  })
  .strict();
export const metaSettingsSchema = scheduleSettingsSchema.refine(
  (s) => !s.monthly,
);
export type ScheduleSettings = z.infer<typeof scheduleSettingsSchema>;
export function localDate(now: Date, timezone: string) {
  const d = getCalendarDateInTimezone(now, timezone);
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}
const dayShift = (iso: string, days: number) =>
  new Date(Date.parse(iso + "T12:00:00Z") + days * 86400000)
    .toISOString()
    .slice(0, 10);
function localKey(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (key: string) => parts.find((p) => p.type === key)!.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
/** DST folds use the first occurrence; nonexistent local times move to the first valid minute afterwards. */
export function localTimeToUtc(
  dateIso: string,
  time: string,
  timezone: string,
): Date {
  const key = `${dateIso}T${time}`,
    target = Date.parse(key + ":00Z");
  const offsets = new Set<number>();
  for (const delta of [-86400000, 0, 86400000]) {
    const at = new Date(target + delta);
    offsets.add(Date.parse(localKey(at, timezone) + ":00Z") - at.getTime());
  }
  const matches = [...offsets]
    .map((offset) => new Date(target - offset))
    .filter((at) => localKey(at, timezone) === key)
    .sort((a, b) => a.getTime() - b.getTime());
  if (matches.length) return matches[0];
  const low = target - Math.max(...offsets) - 3 * 3600000,
    high = target - Math.min(...offsets) + 3 * 3600000;
  for (let ms = low; ms <= high; ms += 60000) {
    const local = localKey(new Date(ms), timezone);
    if (local.slice(0, 10) === dateIso && local >= key) return new Date(ms);
  }
  throw Error("Could not resolve the scheduled local time.");
}
function scheduledDay(settings: ScheduleSettings, date: string) {
  const d = new Date(date + "T12:00Z");
  if (settings.anchorDate && date < settings.anchorDate) return false;
  if (settings.intervalDays && settings.anchorDate)
    return (
      Math.round(
        (Date.parse(date) - Date.parse(settings.anchorDate)) / 86400000,
      ) %
        settings.intervalDays ===
      0
    );
  if (settings.cadence === "DAILY") return true;
  if (settings.cadence === "WEEKLY") return d.getUTCDay() === settings.weekday;
  if (settings.cadence === "MONTHLY")
    return (
      d.getUTCDate() ===
      Math.min(
        settings.monthDay,
        new Date(
          Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
        ).getUTCDate(),
      )
    );
  if (!settings.anchorDate) throw Error("Choose a fortnightly anchor date.");
  return (
    date >= settings.anchorDate &&
    Math.round(
      (Date.parse(date) - Date.parse(settings.anchorDate)) / 86400000,
    ) %
      14 ===
      0
  );
}
export function nextScheduledAt(
  settings: ScheduleSettings,
  after = new Date(),
): Date {
  const today = localDate(after, settings.timezone);
  const start =
    settings.anchorDate && settings.anchorDate > today
      ? settings.anchorDate
      : today;
  for (let i = 0; i < 370; i++) {
    const date = dayShift(start, i);
    if (!scheduledDay(settings, date)) continue;
    const candidate = localTimeToUtc(date, settings.time, settings.timezone);
    if (candidate > after) return candidate;
  }
  throw Error("No upcoming occurrence could be calculated.");
}
/** Latest due local occurrence: bounded by calendar cadence, not by duration of downtime. */
export function latestScheduledAt(
  settings: ScheduleSettings,
  notBefore: Date,
  now = new Date(),
): Date {
  const today = localDate(now, settings.timezone);
  for (let i = 0; i < 370; i++) {
    const date = dayShift(today, -i);
    if (!scheduledDay(settings, date)) continue;
    const candidate = localTimeToUtc(date, settings.time, settings.timezone);
    if (candidate <= now) {
      if (candidate < notBefore) break;
      return candidate;
    }
  }
  throw Error("No due occurrence matches the saved schedule.");
}
export function periodForOccurrence(settings: ScheduleSettings, dueAt: Date) {
  if (settings.cadence === "MONTHLY" && !settings.reportDays)
    return previousCompleteMonth(dueAt, settings.timezone, settings.monthsBack);
  const date = localDate(dueAt, settings.timezone);
  const days =
    settings.reportDays ??
    (settings.cadence === "DAILY"
      ? 1
      : settings.cadence === "FORTNIGHTLY"
        ? 14
        : 7);
  return { startIso: dayShift(date, -days), endIso: dayShift(date, -1) };
}

export function formatSchedulePeriod({
  startIso,
  endIso,
}: {
  startIso: string;
  endIso: string;
}) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).formatRange(new Date(startIso), new Date(endIso));
}
