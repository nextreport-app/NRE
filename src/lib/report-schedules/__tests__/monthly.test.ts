import { describe, expect, it } from "vitest";
import {
  monthlySetupSchema,
  metaSettingsSchema,
  periodForOccurrence,
  scheduleSettingsSchema,
} from "../calendar";
import { dataReadyAt } from "../monthly-draft";
import { monthlyTitle } from "../monthly-settings";
import { buildScheduleNotice } from "../notice-email";
import { automationMatches } from "../../reporting-automation/model";
import { performanceTitle } from "../../performance-reports/titles";
import { reportDeliverySummary } from "../../report-delivery-summary";
import { buildReportEmailSubject } from "../../email-template";
import { hasReportAutomation } from "../offer";

const ga4 = { ga4PropertyId: "123" };
const gsc = { gscSiteUrl: "sc-domain:example.test" };
const meta = { metaAdAccountId: "act_1" };
const settings = scheduleSettingsSchema.parse({
  monthly: gsc,
  cadence: "MONTHLY",
  reportType: "MONTHLY",
  timezone: "Asia/Kolkata",
  monthDay: 1,
  time: "00:00",
  recipients: ["OWNER@example.test", "owner@example.test"],
});
const dueAt = new Date("2026-10-31T18:30:00Z");
const setup = {
  action: "saveMonthly",
  settings,
  requestId: "9a9fccca-563a-422f-85fa-982fc3114843",
  reviewed: true,
};

describe("opt-in monthly drafts", () => {
  it("keeps Google sources off legacy Meta settings and requires explicit confirmation", () => {
    expect(monthlySetupSchema.parse(setup).settings.recipients).toEqual([
      "owner@example.test",
    ]);
    expect(
      monthlySetupSchema.safeParse({ ...setup, reviewed: false }).success,
    ).toBe(false);
    expect(metaSettingsSchema.safeParse(settings).success).toBe(false);
    expect(hasReportAutomation("MONTHLY", [{ settings }])).toBe(false);
    expect(monthlyTitle({ ...ga4, ...meta })).toBe("Unified monthly client");
  });
  it.each([
    { monthly: {} },
    { monthly: meta },
    { monthly: { ...gsc, token: "hidden" } },
    { cadence: "WEEKLY" },
    { reportType: "COMPARISON" },
    { reportDays: 7 },
    { campaignNames: ["campaign"] },
    { showBudget: true },
    { recipients: [] },
    { monthsBack: 3 },
  ])("rejects mismatched or incomplete setup %j", (bad) => {
    expect(
      monthlySetupSchema.safeParse({
        ...setup,
        settings: { ...settings, ...bad },
      }).success,
    ).toBe(false);
  });
  it("uses the client's month and the Search Console Pacific cutoff across the DST change", () => {
    expect(periodForOccurrence(settings, dueAt)).toEqual({
      startIso: "2026-10-01",
      endIso: "2026-10-31",
    });
    expect(dataReadyAt(settings, dueAt).toISOString()).toBe(
      "2026-11-03T08:00:00.000Z",
    );
    expect(
      dataReadyAt({ ...settings, monthly: ga4 }, dueAt).toISOString(),
    ).toBe("2026-11-01T12:00:00.000Z");
    expect(
      dataReadyAt({ ...settings, monthsBack: 2 }, dueAt).toISOString(),
    ).toBe("2026-10-03T07:00:00.000Z");
  });
  it("only offers matching single-source monthly tasks for the same client and period", () => {
    const routine = {
      reportPlatform: "GA4",
      reportType: "WEBSITE",
      cadence: "MONTHLY_FIXED",
    };
    const schedule = (monthly: object, monthsBack = 1) => ({
      clientId: "a",
      cadence: "slot",
      enabled: true,
      settingsJson: JSON.stringify({ ...settings, monthly, monthsBack }),
    });
    expect(automationMatches("a", routine, schedule(ga4))).toBe(true);
    expect(
      automationMatches(
        "a",
        { ...routine, reportPlatform: "SEARCH_CONSOLE" },
        schedule(gsc),
      ),
    ).toBe(true);
    expect(automationMatches("b", routine, schedule(ga4))).toBe(false);
    expect(automationMatches("a", routine, schedule(gsc))).toBe(false);
    expect(automationMatches("a", routine, schedule({ ...ga4, ...gsc }))).toBe(
      false,
    );
    expect(
      automationMatches("a", { ...routine, cadence: "WEEKLY" }, schedule(ga4)),
    ).toBe(false);
    expect(automationMatches("a", routine, schedule(ga4, 2))).toBe(false);
    expect(
      automationMatches(
        "a",
        { ...routine, reportPlatform: "META", reportType: "MONTHLY" },
        schedule({ ...ga4, ...meta }),
      ),
    ).toBe(false);
  });
  it("describes the saved month without exposing recipient or connection details in the owner notice", () => {
    const notice = buildScheduleNotice({
      settingsJson: JSON.stringify({ settings }),
      dueAt,
      ready: true,
      clientId: "client",
      clientName: "Demo",
      error: null,
    });
    expect(notice.subject).toContain("Search Console monthly report");
    expect(notice.text).toContain("Oct 2026");
    expect(notice.html).not.toMatch(/example.test|sc-domain/);
  });
  it.each([
    ["GA4", "Google Analytics 4 report"],
    ["SEARCH_CONSOLE", "Search Console report"],
    ["UNIFIED", "Unified monthly client report"],
  ])("uses one consistent %s browser and email title", (platform, title) => {
    expect(performanceTitle(platform)).toEqual(title);
    const summary = reportDeliverySummary({
      platform,
      reportType: platform === "UNIFIED" ? "MONTHLY" : "WEBSITE",
      summaryJson: JSON.stringify({
        kind: "performance",
        current: periodForOccurrence(settings, dueAt),
      }),
      weekStart: null,
      weekEnd: null,
    });
    const subject = buildReportEmailSubject({
      platform,
      clientName: "Demo",
      ...summary,
    });
    expect(subject).toContain("Demo — " + title + " — ");
    expect(summary.dateRange).toMatch(
      platform === "UNIFIED" ? /^October 2026$/ : /31 Oct 2026/,
    );
  });
});
