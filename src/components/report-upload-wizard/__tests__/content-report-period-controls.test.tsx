import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ContentReportPeriodControls } from "../ui/content-report-period-controls";
const { state } = vi.hoisted(() => ({ state: { dataSourceMode: "csv", clientTimezone: "UTC", customStart: "2026-10-21", customEnd: "2026-11-19", dateBounds: { minIso: "2026-10-01", maxIso: "2026-11-19" } } }));
vi.mock("../wizard-context", () => ({ useWizardContext: () => state }));
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-21T12:00:00Z")); });
afterEach(() => vi.useRealTimers());
describe("Breakdown and creative period controls", () => {
  it.each(["csv", "api"])("preserves each selected range behind the shared calendar trigger for %s", mode => {
    state.dataSourceMode = mode;
    const end = mode === "csv" ? "2026-11-19" : "2026-11-20";
    for (const [start] of [[mode === "csv" ? "2026-11-13" : "2026-11-14", "Last 7 days"], [mode === "csv" ? "2026-10-21" : "2026-10-22", "Last 30 days"], ["2026-11-01", "Custom date range"]]) {
      state.customStart = start; state.customEnd = end;
      const html = renderToStaticMarkup(<ContentReportPeriodControls/>);
      const buttons = html.match(/<button[^>]*>[\s\S]*?<\/button>/g)!;
      expect(buttons).toHaveLength(1);
      expect(html).toContain('aria-label="Reporting period"');
      expect(html).toContain('aria-haspopup="dialog"');
      expect(html).toContain('aria-expanded="false"');
      for(const day of [start,end])expect(html).toContain(new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z")));
      expect(html).not.toContain('type="date"');

    }
  });
});
