import { it, expect } from "vitest";
import { taskBucket, taskDueLabel, taskCadence } from "../model";
import { reminderSettingsSchema } from "../../report-reminders/model";
const routine = {
  cadence: "WEEKLY",
  intervalDays: 7,
  monthDay: 17,
  time: "09:00",
  timezone: "America/Los_Angeles",
  nextDueAt: "2026-12-17T17:00Z",
  leadDays: 3,
  enabled: true,
};
it("groups by the client’s local date, including near midnight", () => {
  const now = new Date("2026-12-18T01:00Z");
  expect(taskBucket(routine, now)).toBe("today");
  expect(taskDueLabel(routine, now)).toBe("Today");
  const tomorrow = new Date("2026-12-18T18:00Z");
  expect(taskBucket(routine, tomorrow)).toBe("overdue");
  expect(taskDueLabel(routine, tomorrow)).toBe("Yesterday · Overdue");
  expect(taskBucket({ ...routine, enabled: false }, tomorrow)).toBe("paused");
  expect(taskBucket(null, now)).toBe("unconfigured");
  expect(taskBucket({ ...routine, nextDueAt: "2026-12-19T17:00Z" }, now)).toBe(
    "upcoming",
  );
});
it("distinguishes 30 days from calendar-month schedules", () => {
  expect(taskCadence({ ...routine, cadence: "CUSTOM", intervalDays: 30 })).toBe(
    "Every 30 days",
  );
  expect(taskCadence({ ...routine, cadence: "MONTHLY" })).toContain(
    "calendar month",
  );
});
it("preserves legacy monthly scope and rejects mismatched source/type", () => {
  const base = {
    cadence: "MONTHLY",
    firstDate: "2026-12-17",
    time: "09:00",
    timezone: "UTC",
  };
  expect(reminderSettingsSchema.parse(base).reportType).toBe("MONTHLY");
  expect(
    reminderSettingsSchema.safeParse({ ...base, reportPlatform: "GA4" }).success,
  ).toBe(true);
  expect(reminderSettingsSchema.parse({...base,reportPlatform:"SEARCH_CONSOLE"}).reportType).toBe("WEBSITE");
  expect(
    reminderSettingsSchema.safeParse({
      ...base,
      reportPlatform: "META",
      reportType: "WEBSITE",
    }).success,
  ).toBe(false);
});
