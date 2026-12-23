import { describe, expect, it } from "vitest";
import { scheduleSettingsSchema } from "../calendar";
import { sameScheduleTiming, scheduleCreationId } from "../identity";
const base = scheduleSettingsSchema.parse({ cadence: "WEEKLY", intervalDays: 14, anchorDate: "2026-12-01", time: "10:00", timezone: "UTC", recipients: ["test@example.test"] });
describe("schedule identity and timing", () => {
  it("ignores report content edits and unused weekday/month-day fields for an interval", () => {
    expect(sameScheduleTiming(base, { ...base, recipients: ["new@example.test"], weekday: 6, monthDay: 31 })).toBe(true);
    expect(sameScheduleTiming(base, { ...base, intervalDays: 7 })).toBe(false);
    expect(sameScheduleTiming(base, { ...base, anchorDate: "2026-12-15" })).toBe(false);
    expect(sameScheduleTiming(base, { ...base, time: "11:00" })).toBe(false);
  });
  it("preserves a legacy weekly phase but detects a deliberately postponed start", () => {
    const previous = { ...base, intervalDays: undefined, anchorDate: undefined, weekday: 1 };
    const now = new Date("2026-12-23T12:00Z");
    expect(sameScheduleTiming(previous, { ...previous, intervalDays: 7, anchorDate: "2026-12-28" }, now)).toBe(true);
    expect(sameScheduleTiming(previous, { ...previous, intervalDays: 7, anchorDate: "2027-01-04" }, now)).toBe(false);
  });
  it("recognizes a legacy monthly schedule clamped to February's last day", () => {
    const previous = { ...base, cadence: "MONTHLY" as const, intervalDays: undefined, anchorDate: undefined, monthDay: 31 };
    const now = new Date("2027-02-01T12:00Z");
    expect(sameScheduleTiming(previous, { ...previous, anchorDate: "2027-02-28" }, now)).toBe(true);
    expect(sameScheduleTiming(previous, { ...previous, anchorDate: "2027-03-31" }, now)).toBe(false);
  });
  it("scopes independent schedule requests to both client and owner", () => {
    expect(scheduleCreationId("a", "client", "request")).toBe(scheduleCreationId("a", "client", "request"));
    expect(scheduleCreationId("a", "client", "request")).not.toBe(scheduleCreationId("b", "client", "request"));
    expect(scheduleCreationId("a", "client", "request")).not.toBe(scheduleCreationId("a", "other", "request"));
  });
});
