import { expect, it } from "vitest";
import { reportingStartSteps, type ReportingStartClient } from "../reporting-start";
const client: ReportingStartClient = { id: "one/two", name: "Business & Co", report: null, sentAt: null, repeatPlanned: false };
it("starts with generation, allowing a deadline but no premature sharing or automation", () => {
  const steps = reportingStartSteps(client);
  expect(steps.map(s => s.done)).toEqual([false, false, false]);
  expect(steps[0].href).toBe("/clients/one%2Ftwo/reports/new");
  expect(steps[1].href).toBeNull();
  expect(steps[2].alternative).toBeNull();
  expect(steps[2].href).toBe("/reports?tab=todo&client=one%2Ftwo&setup=1");
});
it("generation alone does not count as sharing or a repeat plan", () => {
  const steps = reportingStartSteps({ ...client, report: { id: "report", emailsSent: 0 } });
  expect(steps.map(s => s.done)).toEqual([true, false, false]);
  expect(steps[1].href).toContain("/reports/report/view?back=");
  expect(steps[2].alternative).toBe("/reports/automation/Business%20%26%20Co?client=one%2Ftwo");
});
it.each([{ emailsSent: 1, sentAt: null }, { emailsSent: 0, sentAt: "2026-12-23T12:00:00Z" }])("recognizes recorded email/manual sharing separately from planning", ({ emailsSent, sentAt }) => {
  expect(reportingStartSteps({ ...client, report: { id: "report", emailsSent }, sentAt }).map(s => s.done)).toEqual([true, true, false]);
});
it("a reminder without a completed report does not imply generation or sharing", () => {
  expect(reportingStartSteps({ ...client, sentAt: "2026-12-23T12:00Z", repeatPlanned: true }).map(s => s.done)).toEqual([false, false, true]);
});
