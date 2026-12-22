import {expect, it} from "vitest";
import {hasReportAutomation} from "../offer";
it("suppresses an offer only for the same report layout, including paused and legacy schedules",()=>{
 const schedules=[{enabled:false,settings:{cadence:"MONTHLY",reportType:"WEEKLY"}}];
 expect(hasReportAutomation("WEEKLY",schedules)).toBe(true);
 expect(hasReportAutomation("MONTHLY",schedules)).toBe(false);
 expect(hasReportAutomation("DAY_BREAKDOWN",[{settings:{cadence:"DAILY"}}])).toBe(true);
 expect(hasReportAutomation("WEEKLY",[])).toBe(false);
});
