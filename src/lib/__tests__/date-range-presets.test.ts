import {expect,it} from "vitest";
import {calendarPreset,calendarRangeError,calendarToday,RANGE_PRESETS} from "../date-range-presets";
const bounds={today:"2026-12-17",maxIso:"2026-12-16",maxDays:90};
it("provides every requested preset and uses account-local calendar days",()=>{
 expect(RANGE_PRESETS.map(p=>p.label)).toEqual(["Today","Yesterday","Last 7 days","Last 14 days","Last 30 days","This month","Last month","Maximum","Custom"]);
 expect(calendarToday("America/Los_Angeles",new Date("2026-12-17T01:00:00Z"))).toBe("2026-12-16");
});
it("uses inclusive completed-day ranges without silently changing unavailable Today",()=>{
 expect(calendarPreset("last7",bounds)).toEqual({startIso:"2026-12-10",endIso:"2026-12-16"});
 expect(calendarPreset("last14",bounds)).toEqual({startIso:"2026-12-03",endIso:"2026-12-16"});
 expect(calendarPreset("last30",bounds)).toEqual({startIso:"2026-11-17",endIso:"2026-12-16"});
 expect(calendarPreset("yesterday",bounds)).toEqual({startIso:"2026-12-16",endIso:"2026-12-16"});
 expect(calendarRangeError(calendarPreset("today",bounds),bounds)).toContain("available through");
});
it("handles leap years, month boundaries and incomplete current months",()=>{
 expect(calendarPreset("lastMonth",{...bounds,today:"2024-03-01",maxIso:"2024-02-29"})).toEqual({startIso:"2024-02-01",endIso:"2024-02-29"});
 expect(calendarPreset("thisMonth",bounds)).toEqual({startIso:"2026-12-01",endIso:"2026-12-16"});
 expect(calendarRangeError(calendarPreset("thisMonth",{...bounds,today:"2027-01-01",maxIso:"2026-12-31"}),bounds)).toContain("End date");
});
it("Maximum respects both source coverage and the supported per-request range",()=>{
 expect(calendarPreset("maximum",{...bounds,maxDays:30})).toEqual({startIso:"2026-11-17",endIso:"2026-12-16"});
 expect(calendarPreset("maximum",{...bounds,minIso:"2026-12-01"})).toEqual({startIso:"2026-12-01",endIso:"2026-12-16"});
 const lag={...bounds,maxIso:"2026-12-14"};
 expect(calendarRangeError(calendarPreset("yesterday",lag),lag)).toContain("available through");
});
it("rejects malformed dates, reversed dates, unavailable history and overlong ranges",()=>{
 expect(calendarRangeError({startIso:"2026-02-30",endIso:"2026-03-01"},bounds)).toContain("valid");
 expect(calendarRangeError({startIso:"2026-12-16",endIso:"2026-12-15"},bounds)).toContain("End date");
 expect(calendarRangeError({startIso:"2026-01-01",endIso:"2026-12-16"},bounds)).toContain("up to 90");
 expect(calendarRangeError({startIso:"2026-12-01",endIso:"2026-12-16"},{...bounds,minIso:"2026-12-05"})).toContain("history starts");
});

it("reuses timezone rules without keeping a previous day or another property's date", () => {
  const before = new Date("2026-03-08T07:59:59Z");
  const midnight = new Date("2026-03-08T08:00:00Z");
  expect(calendarToday("America/Los_Angeles", before)).toBe("2026-03-07");
  expect(calendarToday("Asia/Kolkata", before)).toBe("2026-03-08");
  expect(calendarToday("America/Los_Angeles", midnight)).toBe("2026-03-08");
  expect(() => calendarToday("Bad/Timezone", midnight)).toThrow(RangeError);
});
