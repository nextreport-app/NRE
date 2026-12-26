import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WeeklyPeriodControls } from "../ui/weekly-period-controls";
import { ReportPeriodControls } from "../ui/report-period-controls";
import { WizardReportSetupPanel } from "../ui/wizard-report-setup-panel";
vi.mock("@/components/site-theme-provider", () => ({ useSiteTheme: () => ({ locale: "en" }) }));
const { state } = vi.hoisted(() => ({ state: { reportType: "WEEKLY", step: 1, dataSourceMode: "api", clientTimezone: "UTC", dateMode: "last7", customStart: "2026-10-01", customEnd: "2026-10-31", dateBounds: { minIso: "2026-08-01", maxIso: "2026-08-31" } } }));
vi.mock("../wizard-context", () => ({ useWizardContext: () => state }));
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-05T12:00:00Z")); state.reportType = "WEEKLY"; state.dateMode = "last7"; state.dataSourceMode = "api"; state.customStart = "2026-10-01"; state.customEnd = "2026-10-31"; });
afterEach(() => vi.useRealTimers());
describe("shared report controls for API imports", () => {
 it("shows the selected weekly preset and current account dates, ignoring stale CSV bounds", () => {
  const html = renderToStaticMarkup(<WeeklyPeriodControls />);
  const header = html;
  expect(html).toContain('<section aria-label="Weekly report period"');
  expect(html).not.toContain("<details");expect(html).not.toContain("<summary");expect(html).toContain('aria-haspopup="dialog"');
  expect(header).toContain("Weekly report period");
  expect(header).toContain("Last 7 Days");
  expect(header).not.toContain("Report dates:");
  expect(html).toContain('aria-label="Reporting date range"');
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain("29 Oct 2026 – 4 Nov 2026");
  expect(html).not.toContain("2026-08-31"); expect(html).not.toContain("Start date");
 });
 it.each([
  ["2026-10-31", "2026-10-31", "1 day selected"],
  ["2026-10-01", "2026-10-14", "14 days selected"],
  ["2025-12-20", "2026-01-02", "14 days selected"],
  ["2024-02-28", "2024-03-01", "3 days selected"],
 ])("counts the selected calendar days inclusively: %s to %s", (start, end, label) => {
  state.dateMode = "custom"; state.customStart = start; state.customEnd = end;
  const html = renderToStaticMarkup(<WeeklyPeriodControls />);
  expect(html).toContain(label);
  expect(html).not.toContain("Report dates:");
 });
 it("uses the same day-by-day controls without CSV download instructions", () => {
  state.reportType = "DAY_BREAKDOWN"; state.dateMode = "custom";
  const html = renderToStaticMarkup(<ReportPeriodControls />);
  expect(html).toContain("Last 30 days"); expect(html).toContain("Meta data needed:");
  expect(html).not.toContain("Your CSV must");
 });
 it.each(["csv", "api"])("uses a single shared range trigger for %s", source => {
  state.dataSourceMode = source;
  const html = renderToStaticMarkup(<WeeklyPeriodControls />);
  expect(html).toContain('aria-label="Reporting date range"'); expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(1);
  expect(html).not.toContain("Previous 7 days"); expect(html).not.toContain("Last 14 days");
  expect(html).not.toContain("Choose the reporting period"); expect(html).not.toContain("through yesterday");
  expect(html).not.toContain(" · UTC");
 });
 it.each(["prev7", "last14"])("keeps legacy %s dates accessible through Custom", mode => {
  state.dateMode = mode;
  const html = renderToStaticMarkup(<WeeklyPeriodControls />);
  expect(html).toContain('aria-label="Reporting date range"'); expect(html).toContain('aria-haspopup="dialog"');
  expect(html).toContain("22 Oct 2026");
  expect(html).toContain(mode === "prev7" ? "7 days selected" : "Last 14 Days");
 });
 it.each(["csv", "api"] as const)("shows one report selector and only the selected report details for %s", source => {
  const html = renderToStaticMarkup(<WizardReportSetupPanel source={source} reportType="WEEKLY" reportTypeLabel="Weekly overview" platform="META" clientTimezone="UTC" onReportTypeChange={() => {}} />);
  expect(html).toContain("<fieldset"); expect(html).not.toContain("<select"); expect(html.match(/type="radio"/g)).toHaveLength(4); expect(html).toContain("What you get"); expect(html).not.toContain("Close choices"); expect(html).not.toContain("Month + MTD"); expect(html).not.toContain("One day or a date range, with one row per day.");
 });
});
