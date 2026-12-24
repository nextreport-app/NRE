import {expect, it} from "vitest";
import {canOfferReportAutomation, hasReportAutomation} from "../offer";

it.each(["WEEKLY", "MONTHLY", "DAY_BREAKDOWN", "COMPARISON"])("offers automation for standard Meta %s", (type) => {
  expect(canOfferReportAutomation("META", type, null)).toBe(true);
});
it("never offers Weekly automation for a standalone selection", () => {
  expect(canOfferReportAutomation("META", "WEEKLY", { kind: "CREATIVE" })).toBe(false);
  for (const dimension of ["age", "location", "platform", "placement"] as const) {
    expect(canOfferReportAutomation("META", "WEEKLY", { kind: "BREAKDOWN", dimension })).toBe(false);
  }
});
it("excludes unsupported report types and platforms", () => {
  expect(canOfferReportAutomation("META", "HISTORICAL", null)).toBe(false);
  expect(canOfferReportAutomation("GOOGLE", "WEEKLY", null)).toBe(false);
});
it("suppresses an offer only for the same report layout, including paused and legacy schedules",()=>{
 const schedules=[{enabled:false,settings:{cadence:"MONTHLY",reportType:"WEEKLY"}}];
 expect(hasReportAutomation("WEEKLY",schedules)).toBe(true);
 expect(hasReportAutomation("MONTHLY",schedules)).toBe(false);
 expect(hasReportAutomation("DAY_BREAKDOWN",[{settings:{cadence:"DAILY"}}])).toBe(true);
 expect(hasReportAutomation("WEEKLY",[])).toBe(false);
});
