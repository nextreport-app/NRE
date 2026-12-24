import { describe, expect, it } from "vitest";
import { recoveredWizardReport } from "../recovered-wizard-report";
import type { ShareReportData } from "../share-report";

describe("recover a report without its original wizard setup", () => {
  it.each(["WEEKLY", "MONTHLY", "DAY_BREAKDOWN", "COMPARISON", "HISTORICAL", "DAILY"] as const)(
    "uses the completed %s layout and range instead of wizard defaults", (reportType) => {
      const share = { platform: "META", reportType, cover: { dateRange: "Last February" } } as ShareReportData;
      expect(recoveredWizardReport(share)).toEqual({ reportType, range: "Last February", standalone: false, title: null });
    },
  );
  it.each(["Creative Performance Report", "Age Breakdown Report", ""])("never offers Weekly for standalone %s", (title) => {
    const share = { platform: "META", reportType: "WEEKLY", metaContent: { includeStandard: false, title } } as ShareReportData;
    expect(recoveredWizardReport(share)).toMatchObject({ standalone: true, title: title || "Meta Ads report", range: "" });
  });
  it.each([null, {}, { platform: "META" }, { platform: "GA4", reportType: "WEEKLY" }, { platform: "META", reportType: "QUARTER" }])(
    "does not invent a layout for %j", (share) => {
      expect(recoveredWizardReport(share as ShareReportData | null)).toBeNull();
    },
  );
});
