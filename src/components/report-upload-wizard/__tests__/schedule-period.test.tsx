import { afterEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WizardScheduleReport } from "../ui/wizard-schedule-report";

const wizard = vi.hoisted(() => ({
  clientName: "Sample", clientTimezone: "Asia/Kolkata", platform: "META",
  dataSourceMode: "api", reportType: "MONTHLY", reportDesignReady: true,
  reportTypeLabel: () => "Monthly",
  schedulingConfiguration: () => ({ campaignNames: ["A"], wizardOptions: {} }),
  automationSettings: undefined as Record<string, unknown> | undefined,
}));
vi.mock("../wizard-context", () => ({ useWizardContext: () => wizard }));
afterEach(() => {
  vi.useRealTimers();
  wizard.automationSettings = undefined;
});

it("defaults to the previous calendar month and shows the first draft dates", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-25T05:00:00Z"));
  const html = renderToStaticMarkup(<WizardScheduleReport />);
  expect(html).toMatch(/selected="">Previous month/);
  expect(html).toMatch(/1\D+30 Nov 2026/);
  expect(html).toContain("Month before last");
});

it("restores the saved choice and previews the upcoming draft on edit", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-25T05:00:00Z"));
  wizard.automationSettings = {
    cadence: "MONTHLY", anchorDate: "2026-06-26", time: "10:00",
    monthDay: 26, monthsBack: 2, recipients: ["owner@example.test"],
  };
  const html = renderToStaticMarkup(<WizardScheduleReport />);
  expect(html).toMatch(/selected="">Month before last/);
  expect(html).toContain("26 Dec 2026");
  expect(html).toMatch(/1\D+31 Oct 2026/);
});

it("retains the complete-day control for a rolling monthly report", () => {
  wizard.automationSettings = {
    cadence: "WEEKLY", intervalDays: 30, reportDays: 30,
    anchorDate: "2026-06-26", time: "10:00", recipients: ["owner@example.test"],
  };
  const html = renderToStaticMarkup(<WizardScheduleReport />);
  expect(html).toContain("Complete days");
  expect(html).not.toContain("Month before last");
});
