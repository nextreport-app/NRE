import { expect, it } from "vitest";
import { investigate } from "../analysis";
import { fixture } from "./fixture";
import { assessReview, createInvestigationSchema, reviewPeriod } from "../model";
import { investigationReminders } from "../reminders";
const decision = {change:"Changed the lead form", hypothesis:"A clearer form may help", success:"more-outcomes" as const, targetPercent:15};
it("supports 1, 3, and long observation windows across month boundaries", () => {
  expect(reviewPeriod("2026-12-31",1)).toEqual({startIso:"2027-01-01",endIso:"2027-01-01"});
  expect(reviewPeriod("2026-12-31",3).endIso).toBe("2027-01-03");
  const body = {id:"00000000-0000-4000-8000-000000000001",sourceKey:"123",checkedAt:"2026-12-10T12:00:00Z",outcome:"metaLeads",campaignIds:["1"],decision};
  for (const reviewDays of [1,3,7,14,31]) expect(createInvestigationSchema.safeParse({...body,reviewDays}).success).toBe(true);
  for (const reviewDays of [0,-1,1.5,32]) expect(createInvestigationSchema.safeParse({...body,reviewDays}).success).toBe(false);
});
it("compares volume per day instead of unequal totals and withholds short-window verdicts", () => {
  const before = {...investigate(fixture(),"metaLeads"),current:70,period:{startIso:"2026-12-01",endIso:"2026-12-07"}};
  const after = {...before,current:36,period:{startIso:"2026-12-11",endIso:"2026-12-13"}};
  expect(assessReview(before,after,decision)).toMatchObject({state:"target-met",changePercent:expect.closeTo(20)});
  expect(assessReview(before,{...after,period:{startIso:"2026-12-11",endIso:"2026-12-11"}},decision).state).toBe("inconclusive");
});
it("reminds only after the full local window and excludes disabled, disconnected and malformed records", () => {
  const row = {id:"entry",sourceKey:"123",client:{id:"client",accountName:"Client",metaAdAccountId:"act_123"},baselineJson:JSON.stringify({timezone:"America/Chicago",reviewPeriod:{startIso:"2026-12-11",endIso:"2026-12-13"},decision})};
  expect(investigationReminders([row],new Date("2026-12-14T05:59:00Z"))).toEqual([]);
  expect(investigationReminders([row],new Date("2026-12-14T06:00:00Z"))[0]).toMatchObject({id:"investigation:entry",title:"Your change is ready to review"});
  const due = new Date("2026-12-15T12:00Z");
  expect(investigationReminders([{...row,baselineJson:JSON.stringify({...JSON.parse(row.baselineJson),reminderEnabled:false})}],due)).toEqual([]);
  expect(investigationReminders([{...row,sourceKey:"other"},{...row,baselineJson:"bad"}],due)).toEqual([]);
});
