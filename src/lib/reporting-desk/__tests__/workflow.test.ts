import { it, expect } from "vitest";
import {
  routineAvailable,
  routinePrepareHref,
  routineWizardSetup,
  matchingRoutineSchedule,
} from "../workflow";
it("offers enabled Meta and separate website workflows without exposing deferred ads engines", () => {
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
