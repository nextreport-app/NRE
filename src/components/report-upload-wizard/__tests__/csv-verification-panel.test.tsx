import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteThemeProvider } from "@/components/site-theme-provider";
import { CsvVerificationPanel } from "../ui/csv-verification-panel";
import { buildGenerateStepReadinessItems } from "../ui/report-readiness-panel";
import type { CsvVerificationResult } from "@/lib/nre/csv-report-reconciliation";

const matching: CsvVerificationResult = {
  status: "ok",
  checks: [{ scope: "Report week", metric: "Amount spent", status: "ok", reportDisplay: "$100", csvDisplay: "$100" }],
  scopesVerified: ["Report week (Oct 19 - Oct 25)"],
};
const coverageWarnings = [{ scope: "Report week (Oct 19 - Oct 25)", missingDays: ["2026-10-21"], message: "Confirm the export range; dates without delivery may be omitted." }];
function render(verification: CsvVerificationResult) {
  return renderToStaticMarkup(<SiteThemeProvider><CsvVerificationPanel verification={verification} /></SiteThemeProvider>);
}

describe("verification presentation separates numeric mismatches from source coverage", () => {
  it("shows a date review with matching numbers without claiming mismatched totals or full green coverage", () => {
    const verification = { ...matching, coverageWarnings };
    const html = render(verification);
    expect(html).toContain("Source coverage");
    expect(html).toContain("Available source totals match");
    expect(html.indexOf("Source coverage")).toBeGreaterThan(html.indexOf("</summary>"));
    expect(html).not.toMatch(/<details[^>]*\sopen(?:=|>)/);
    expect(html).not.toContain("nre-wizard-callout-warn");
    expect(html).not.toContain("2026-10-21");
    expect(html).toContain("The checked report totals match your imported data.");
    expect(html).toContain("If you expected activity, check the export’s date range.");
    expect(html).not.toContain("unique audiences or AI commentary");
    expect(html).not.toContain("cross-check does not verify");
    expect(html).not.toContain("Deck preview differs");
    expect(html).not.toContain("nre-wizard-callout-success");
    const items = buildGenerateStepReadinessItems({ campaignsSelected: 2, previewStatus: "idle", generateStepPreviewReady: true, csvVerification: verification, previewRefreshing: false, reportTypeLabel: "Weekly" });
    expect(items.find(item => item.id === "csv")).toMatchObject({ status: "warning", label: "Source totals match; review date coverage" });
  });

  it("explains a fully absent selected week while displaying the chart cross-check", () => {
    const html = render({ ...matching, checks: [{ scope: "Last 30 days", metric: "Amount spent", status: "ok", reportDisplay: "$100", csvDisplay: "$100" }], scopesVerified: ["Last 30 days"], coverageWarnings: [{ scope: "Report week (Oct 28 - Nov 3)", missingDays: ["2026-10-28", "2026-11-03"], message: "There are no CSV rows for the selected campaigns in the confirmed report week. Only available chart totals were cross-checked; missing days were not verified as zero." }] });
    expect(html).toContain("Source coverage");
    expect(html).toContain("Available source totals match");
    expect(html).not.toContain("2026-10-28"); expect(html).not.toContain("2026-11-03");
    expect(html).toContain("Some dates have no records for the selected campaigns.");
    expect(html).not.toContain("missing days were not verified as zero");
    expect(html).not.toContain("Source data cross-check not run");
    expect(html).not.toContain("nre-wizard-callout-success");
  });

  it("shows only actual numeric mismatches while retaining the date review", () => {
    const html = render({ ...matching, status: "mismatch", coverageWarnings, checks: [...matching.checks, { scope: "Report week", metric: "WEBSITE LEADS", status: "mismatch", reportDisplay: "1", csvDisplay: "0" }] });
    expect(html).toContain("Deck preview differs from your imported data on 1 total");
    expect(html).toContain("Source coverage");
    expect(html).toContain("WEBSITE LEADS");
    expect(html).not.toContain("Amount spent");
  });

  it("retains the successful section heading without the reporting-window list", () => {
    const html = render(matching);
    expect(html).toContain("nre-wizard-callout-success");
    expect(html).toContain("Source data checks passed");
    expect(html).not.toContain("Report week (Oct 19 - Oct 25)");
    expect(html).not.toContain("Source coverage");
  });
});

describe("comparison import advisories", () => {
  it.each(["Some rows have no Reach value.", "Check Reach. This export has no positive values."])("keeps %s visible before the collapsed totals", message => {
    const verification = { ...matching, metricWarnings: [message] };
    const html = render(verification);
    expect(html).toContain(message);
    expect(html.indexOf(message)).toBeLessThan(html.indexOf("<details"));
    expect(html).not.toContain("Source data checks passed");
    const items = buildGenerateStepReadinessItems({ campaignsSelected: 1, previewStatus: "idle", generateStepPreviewReady: true, csvVerification: verification, previewRefreshing: false, reportTypeLabel: "Comparison" });
    expect(items.find(item => item.id === "csv")).toMatchObject({ status: "warning", detail: message });
  });

  it("hides outdated advice during refresh and clears it for a complete import", () => {
    const verification = { ...matching, metricWarnings: ["Previous file"] };
    const html = renderToStaticMarkup(<SiteThemeProvider><CsvVerificationPanel verification={verification} refreshing /></SiteThemeProvider>);
    expect(html).not.toContain("Previous file");
    expect(render(matching)).not.toContain("Review comparison metrics");
  });
});
