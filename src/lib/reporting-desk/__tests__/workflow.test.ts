import { it, expect } from "vitest";
import {
  dashboardWindow,
  matchesDashboardPeriod,
  routineAvailable,
  routinePrepareHref,
  routineWizardSetup,
  matchingRoutineSchedule,
} from "../workflow";
it("does not count an unrelated saved month towards Google reporting work", () => {
  const range = { startIso: "2026-10-01", endIso: "2026-10-31" };
  expect(
    matchesDashboardPeriod(range, {
      weekStart: "10/01/2026",
      weekEnd: "2026-10-31",
    }),
  ).toBe(true);
  expect(
    matchesDashboardPeriod(range, {
      weekStart: "10/01/2026",
      weekEnd: "2026-11-01",
    }),
  ).toBe(false);
  expect(matchesDashboardPeriod(range, {})).toBe(false);
  expect(matchesDashboardPeriod(null, {})).toBe(true);
});
it("offers Meta workflows without exposing deferred reporting engines", () => {
  expect(routineAvailable("META", "CREATIVE")).toBe(true);
  expect(routineWizardSetup("CREATIVE")).toEqual({
    reportType: "WEEKLY",
    reportSelection: { kind: "CREATIVE" },
  });
  expect(routineAvailable("GOOGLE", "WEEKLY")).toBe(false);
  expect(routineAvailable("TIKTOK", "WEEKLY")).toBe(false);
  expect(routineAvailable("META", "QUARTER")).toBe(false);
  expect(routinePrepareHref("client", "GOOGLE", "WEEKLY")).toBeNull();
  expect(routinePrepareHref("client", "GA4", "WEBSITE")).toBe(
    "/performance/google-analytics?client=client",
  );
  expect(routineAvailable("SEARCH_CONSOLE", "WEBSITE")).toBe(true);
  expect(routineAvailable("GA4", "WEEKLY")).toBe(false);
});
it("keeps the due month stable across time zones, overdue dates and search delays", () => {
  const task = {
    nextDueAt: "2026-12-31T20:00Z",
    timezone: "Asia/Kolkata",
    cadence: "MONTHLY",
    intervalDays: 7,
  };
  const late = new Date("2027-02-11T20:00Z");
  expect(routinePrepareHref("abc", "GA4", "WEBSITE", task, late)).toBe(
    "/performance/google-analytics?client=abc&period=custom&start=2026-12-01&end=2026-12-31",
  );
  expect(
    routinePrepareHref("abc", "SEARCH_CONSOLE", "WEBSITE", task, late),
  ).toContain(
    "search-console?client=abc&period=custom&start=2026-12-01&end=2026-12-31",
  );
  const early = new Date("2027-01-01T18:00Z");
  expect(dashboardWindow("SEARCH_CONSOLE", task, early)?.notice).toContain(
    "delayed",
  );
  expect(
    routinePrepareHref("abc", "SEARCH_CONSOLE", "WEBSITE", task, early),
  ).toBeNull();
});
it("keeps requested report layouts distinct from their preparation frequency", () => {
  const routine = { reportPlatform: "META", reportType: "WEEKLY" };
  const schedule = {
    clientId: "client",
    enabled: true,
    cadence: "FORTNIGHTLY",
    settingsJson: JSON.stringify({ reportType: "WEEKLY" }),
  };
  expect(matchingRoutineSchedule("client", routine, [schedule])).toEqual(
    schedule,
  );
  expect(
    matchingRoutineSchedule(
      "client",
      { reportPlatform: "META", reportType: "DAILY" },
      [
        {
          ...schedule,
          settingsJson: JSON.stringify({ reportType: "DAY_BREAKDOWN" }),
        },
      ],
    ),
  ).toBeTruthy();
  expect(
    matchingRoutineSchedule("client", routine, [
      schedule,
      { ...schedule, cadence: "MONTHLY" },
    ]),
  ).toBeUndefined();
  expect(
    matchingRoutineSchedule("client", routine, [
      { ...schedule, enabled: false },
    ]),
  ).toBeUndefined();
  expect(matchingRoutineSchedule("other", routine, [schedule])).toBeUndefined();
  expect(
    matchingRoutineSchedule("client", routine, [
      { ...schedule, settingsJson: "{" },
    ]),
  ).toBeUndefined();
});
it("maps legacy daily layouts safely and keeps normal report preparation in import", () => {
  expect(routineWizardSetup("DAILY")?.reportType).toBe("DAY_BREAKDOWN");
  expect(routineWizardSetup("MONTHLY")?.reportType).toBe("MONTHLY");
  expect(routineWizardSetup("YTD")).toBeNull();
  expect(routinePrepareHref("client", "META", "MONTHLY")).toBe(
    "/clients/client/reports/new?routine=1",
  );
});
