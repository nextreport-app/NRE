import { clientPerformanceHref } from "@/lib/client-card-summary";
import { expect, it } from "vitest";
import { clientDueTime, matchesClientFilter, type ClientListItem } from "../client-list";
const base:ClientListItem={id:"a",accountName:"A",currency:"USD",timezone:"Asia/Kolkata",hasPreviousMonthData:false,previousMonthDataUpdatedAt:null,hasGa4Property:false,ga4PropertyName:null,reminderNow:"2026-12-02T06:00:00Z"};
it("counts only scheduled clients as automated and broken connections as issues",()=>{
 expect(matchesClientFilter(base,"automation")).toBe(false);
 expect(matchesClientFilter({...base,nextScheduleAt:"2026-12-03T06:00Z"},"automation")).toBe(true);
 expect(matchesClientFilter({...base,ga4Connection:"not-linked"},"issues")).toBe(false);
 expect(matchesClientFilter({...base,gscConnection:"reconnect"},"issues")).toBe(true);
});
it("uses enabled reminders in their timezone and ignores paused reminders",()=>{
 const reminder={cadence:"WEEKLY",intervalDays:7,monthDay:1,time:"09:00",timezone:"America/Los_Angeles",nextDueAt:"2026-12-02T17:00:00Z",leadDays:2,enabled:true};
 const client={...base,reminder} as ClientListItem;
 expect(matchesClientFilter(client,"due")).toBe(true);
 expect(clientDueTime(client)).toBe(Date.parse(reminder.nextDueAt));
 expect(matchesClientFilter({...client,reminder:{...client.reminder!,enabled:false}},"due")).toBe(false);
 expect(clientDueTime({...client,reminder:{...client.reminder!,enabled:false}})).toBe(Infinity);
 expect(clientDueTime(base)).toBe(Infinity);
});

it.each([
  [{}, "/performance/meta-ads"],
  [{ metaConnection: "connected", ga4Connection: "connected" }, "/performance/meta-ads"],
  [{ metaConnection: "reconnect" }, "/performance/meta-ads"],
  [{ ga4Connection: "connected" }, "/performance/google-analytics"],
  [{ hasGa4Property: true }, "/performance/google-analytics"],
  [{ gscConnection: "connected" }, "/performance/search-console"],
] as const)("opens a relevant client dashboard for %j", (connections, path) => {
  expect(clientPerformanceHref({ id: "a/b", ...connections })).toBe(`${path}?client=a%2Fb`);
});
