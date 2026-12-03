import { expect, it } from "vitest";
import { insightPeriods, insightPreset } from "../insight-periods";
it("uses account calendar dates for presets and custom windows", () => {
  const now = new Date("2026-12-03T01:00:00Z");
  expect(insightPreset("America/Los_Angeles", 7, now)).toEqual({
    start: "2026-11-25",
    end: "2026-12-01",
  });
  expect(
    insightPeriods("UTC", { start: "2026-11-01", end: "2026-11-30" }, now).days,
  ).toBe(30);
});
it("rejects invalid, reversed, future and overlong windows", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  for (const range of [
    { start: "2026-11-31", end: "2026-12-01" },
    { start: "2026-12-01", end: "2026-11-30" },
    { start: "2026-12-03", end: "2026-12-03" },
    { start: "2026-10-01", end: "2026-11-30" },
  ])
    expect(() => insightPeriods("UTC", range, now)).toThrow();
});
