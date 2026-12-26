import { describe, it, expect } from "vitest";
import { scheduleRunLabel } from "../cadence";
import {
  scheduleSettingsSchema,
  nextScheduledAt,
  periodForOccurrence,
  localTimeToUtc,
} from "../calendar";
const settings = scheduleSettingsSchema.parse({
  cadence: "WEEKLY",
  time: "09:00",
  timezone: "Asia/Kolkata",
  recipients: [" CLIENT@EXAMPLE.COM ", "client@example.com"],
});
it("distinguishes approval from delivery in the prepared report list", () => {
  expect(scheduleRunLabel("READY")).toBe("Ready to review");
  expect(scheduleRunLabel("APPROVED")).toBe("Ready to send");
  expect(scheduleRunLabel("SENT")).toBe("Sent");
  expect(scheduleRunLabel("FAILED")).toBe("Needs attention");
});
describe("scheduled calendar", () => {
  it("normalizes and deduplicates recipients", () =>
    expect(settings.recipients).toEqual(["client@example.com"]));
  it.each([0, 32])("rejects unsupported monthly day %s", (monthDay) =>
    expect(
      scheduleSettingsSchema.safeParse({ ...settings, monthDay }).success,
    ).toBe(false),
  );
  it("rejects invalid timezone and times", () => {
    expect(
      scheduleSettingsSchema.safeParse({ ...settings, timezone: "Delhi" })
        .success,
    ).toBe(false);
    expect(
      scheduleSettingsSchema.safeParse({ ...settings, time: "24:00" }).success,
    ).toBe(false);
  });
  it("schedules in account timezone and skips the current occurrence", () => {
    expect(
      nextScheduledAt(settings, new Date("2026-11-22T12:00Z")).toISOString(),
    ).toBe("2026-11-23T03:30:00.000Z");
    expect(
      nextScheduledAt(settings, new Date("2026-11-23T03:30Z")).toISOString(),
    ).toBe("2026-11-30T03:30:00.000Z");
  });
  it("uses closed days anchored to the occurrence, not worker time", () =>
    expect(
      periodForOccurrence(settings, new Date("2026-11-23T03:30Z")),
    ).toEqual({ startIso: "2026-11-16", endIso: "2026-11-22" }));
  it.each([
    ["2028-03-01T03:30Z", "2028-02-01", "2028-02-29"],
    ["2027-01-01T03:30Z", "2026-12-01", "2026-12-31"],
  ])("covers previous full calendar month %s", (date, startIso, endIso) =>
    expect(
      periodForOccurrence({ ...settings, cadence: "MONTHLY" }, new Date(date)),
    ).toEqual({ startIso, endIso }),
  );
  it("moves a DST gap to the first valid minute", () =>
    expect(
      localTimeToUtc("2027-03-14", "02:30", "America/New_York").toISOString(),
    ).toBe("2027-03-14T07:00:00.000Z"));
  it("chooses the first occurrence of a DST fold", () =>
    expect(
      localTimeToUtc("2026-11-01", "01:30", "America/New_York").toISOString(),
    ).toBe("2026-11-01T05:30:00.000Z"));
});

it("prepares daily at the local time and reports only yesterday", () => {
  const daily = { ...settings, cadence: "DAILY" as const };
  expect(
    nextScheduledAt(daily, new Date("2026-11-23T03:30Z")).toISOString(),
  ).toBe("2026-11-24T03:30:00.000Z");
  expect(periodForOccurrence(daily, new Date("2026-11-23T03:30Z"))).toEqual({
    startIso: "2026-11-22",
    endIso: "2026-11-22",
  });
});
it("requires a valid anchor for fortnightly and rejects unsupported budget cover", () => {
  expect(
    scheduleSettingsSchema.safeParse({ ...settings, cadence: "FORTNIGHTLY" })
      .success,
  ).toBe(false);
  expect(
    scheduleSettingsSchema.safeParse({
      ...settings,
      cadence: "FORTNIGHTLY",
      anchorDate: "2026-02-30",
    }).success,
  ).toBe(false);
  expect(
    scheduleSettingsSchema.safeParse({
      ...settings,
      cadence: "DAILY",
      showBudget: true,
    }).success,
  ).toBe(false);
});
it("anchors every 14 local days without gaps over month/year boundaries", () => {
  const fortnightly = scheduleSettingsSchema.parse({
    ...settings,
    cadence: "FORTNIGHTLY",
    anchorDate: "2026-12-23",
  });
  const a = nextScheduledAt(fortnightly, new Date("2026-12-01T00:00Z"));
  const b = nextScheduledAt(fortnightly, a);
  expect(a.toISOString()).toBe("2026-12-23T03:30:00.000Z");
  expect(b.toISOString()).toBe("2027-01-06T03:30:00.000Z");
  expect(periodForOccurrence(fortnightly, a)).toEqual({
    startIso: "2026-12-09",
    endIso: "2026-12-22",
  });
  expect(periodForOccurrence(fortnightly, b)).toEqual({
    startIso: "2026-12-23",
    endIso: "2027-01-05",
  });
});
it("keeps fortnightly local time across DST, rather than adding 336 UTC hours", () => {
  const fortnightly = scheduleSettingsSchema.parse({
    ...settings,
    cadence: "FORTNIGHTLY",
    anchorDate: "2027-03-07",
    timezone: "America/New_York",
  });
  const a = nextScheduledAt(fortnightly, new Date("2027-03-06T00:00Z")),
    b = nextScheduledAt(fortnightly, a);
  expect(a.toISOString()).toBe("2027-03-07T14:00:00.000Z");
  expect(b.toISOString()).toBe("2027-03-21T13:00:00.000Z");
});
it("resolves the latest occurrence directly after more than 400 daily cycles", async () => {
  const { latestScheduledAt } = await import("../calendar");
  const daily = { ...settings, cadence: "DAILY" as const };
  expect(
    latestScheduledAt(
      daily,
      new Date("2020-01-01T00:00Z"),
      new Date("2026-11-23T12:00Z"),
    ).toISOString(),
  ).toBe("2026-11-23T03:30:00.000Z");
  expect(
    latestScheduledAt(
      daily,
      new Date("2020-01-01T00:00Z"),
      new Date("2026-11-23T02:00Z"),
    ).toISOString(),
  ).toBe("2026-11-22T03:30:00.000Z");
});
it("supports daily and fortnightly DST gaps/folds with one occurrence per local day", () => {
  const daily = {
    ...settings,
    cadence: "DAILY" as const,
    timezone: "America/New_York",
    time: "02:30",
  };
  expect(
    nextScheduledAt(daily, new Date("2027-03-14T00:00Z")).toISOString(),
  ).toBe("2027-03-14T07:00:00.000Z");
  const fold = { ...daily, time: "01:30" };
  expect(
    nextScheduledAt(fold, new Date("2026-11-01T05:30Z")).toISOString(),
  ).toBe("2026-11-02T06:30:00.000Z");
});


it("does not confuse a Sunday-night Chicago clock with Monday's weekly occurrence", () => {
  const chicago = { ...settings, timezone: "America/Chicago", weekday: 1, time: "23:05" };
  // Sunday Nov 22, 23:02 Chicago. A Monday schedule is a day away, not three minutes.
  const now = new Date("2026-11-23T05:02:00Z");
  expect(nextScheduledAt(chicago, now).toISOString()).toBe("2026-11-24T05:05:00.000Z");
  expect(nextScheduledAt({ ...chicago, weekday: 0 }, now).toISOString()).toBe("2026-11-23T05:05:00.000Z");
});
it.each([
  ["Asia/Kolkata", "2026-11-23T03:30:00.000Z"],
  ["America/Chicago", "2026-11-23T15:00:00.000Z"],
  ["Europe/London", "2026-11-23T09:00:00.000Z"],
  ["Australia/Sydney", "2026-11-23T22:00:00.000Z"],
])("uses the actual account timezone %s for the same 09:00 daily setting", (timezone, expected) => {
  expect(nextScheduledAt({ ...settings, cadence: "DAILY", timezone }, new Date("2026-11-23T00:00:00Z")).toISOString()).toBe(expected);
});
it("honors an explicit first date and independent custom preparation/report windows", () => {
  const custom=scheduleSettingsSchema.parse({...settings,anchorDate:"2026-12-20",intervalDays:3,reportDays:7});
  expect(nextScheduledAt(custom,new Date("2026-12-10T12:00Z")).toISOString()).toBe("2026-12-20T03:30:00.000Z");
  expect(nextScheduledAt(custom,new Date("2026-12-20T03:30Z")).toISOString()).toBe("2026-12-23T03:30:00.000Z");
  expect(periodForOccurrence(custom,new Date("2026-12-23T03:30Z"))).toEqual({startIso:"2026-12-16",endIso:"2026-12-22"});
  expect(scheduleSettingsSchema.safeParse({...custom,intervalDays:0}).success).toBe(false);
  expect(scheduleSettingsSchema.safeParse({...custom,intervalDays:32}).success).toBe(false);
  expect(scheduleSettingsSchema.safeParse({...custom,anchorDate:undefined}).success).toBe(false);
});
it("does not prepare a calendar-month report before its chosen first date",()=>{
 const monthly=scheduleSettingsSchema.parse({...settings,cadence:"MONTHLY",anchorDate:"2027-02-10",monthDay:10});
 expect(nextScheduledAt(monthly,new Date("2026-12-01T00:00Z")).toISOString()).toBe("2027-02-10T03:30:00.000Z");
 expect(periodForOccurrence(monthly,new Date("2027-02-10T03:30Z"))).toEqual({startIso:"2027-01-01",endIso:"2027-01-31"});
});

it("keeps month-end schedules running in shorter months",()=>{
 const monthEnd=scheduleSettingsSchema.parse({...settings,cadence:"MONTHLY",anchorDate:"2027-01-31",monthDay:31});
 expect(nextScheduledAt(monthEnd,new Date("2027-01-31T04:00Z")).toISOString()).toBe("2027-02-28T03:30:00.000Z");
});

describe("monthly reporting period", () => {
  const monthly = { ...settings, cadence: "MONTHLY", reportType: "MONTHLY", monthDay: 31 };
  it.each([
    ["2026-12-26T10:00Z", "2026-10-01", "2026-10-31"],
    ["2026-12-31T18:30Z", "2026-11-01", "2026-11-30"],
    ["2028-04-30T06:30Z", "2028-02-01", "2028-02-29"],
    ["2027-04-01T00:30Z", "2027-02-01", "2027-02-28"],
  ])("uses the month before last in the account calendar at %s", (date, startIso, endIso) => {
    const config = scheduleSettingsSchema.parse({ ...monthly, monthsBack: 2 });
    expect(periodForOccurrence(config, new Date(date))).toEqual({ startIso, endIso });
  });
  it("preserves the default and preparation time when the month changes", () => {
    const old = scheduleSettingsSchema.parse(monthly);
    const after = new Date("2026-12-01T00:00Z");
    const due = nextScheduledAt(old, after);
    expect(old).not.toHaveProperty("monthsBack");
    expect(periodForOccurrence(old, due)).toEqual({ startIso: "2026-11-01", endIso: "2026-11-30" });
    expect(periodForOccurrence({ ...old, monthsBack: 1 }, due)).toEqual(periodForOccurrence(old, due));
    expect(nextScheduledAt({ ...old, monthsBack: 2 }, after)).toEqual(due);
  });
  it.each([
    { monthsBack: 0 }, { monthsBack: 3 }, { monthsBack: 1.5 }, { monthsBack: "2" },
    { cadence: "WEEKLY" }, { reportType: "COMPARISON" }, { reportDays: 31 },
    { intervalDays: 30, anchorDate: "2026-12-31" },
  ])("rejects invalid or conflicting windows %j", (overrides) => {
    expect(scheduleSettingsSchema.safeParse({ ...monthly, monthsBack: 2, ...overrides }).success).toBe(false);
  });
});
