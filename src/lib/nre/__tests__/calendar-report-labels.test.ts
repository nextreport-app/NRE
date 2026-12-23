import { describe, expect, it } from "vitest";
import { buildReportData, type ReportType } from "../report-data";
import { parseMtdCsvForAdPlatform } from "../tiktok-columns";

const csv = `Campaign name,Day,Amount spent (USD),Impressions,Reach,Link clicks,Results,Result type
Lead campaign,2026-06-30,900,9000,4500,90,90,Website leads
Lead campaign,2026-07-01,10,100,50,1,1,Website leads
Lead campaign,2026-07-19,20,200,100,2,2,Website leads`;
const rows = parseMtdCsvForAdPlatform(Buffer.from(csv), "META").rows;
const options = {
  accountName: "Synthetic incomplete export",
  currencySymbol: "$",
  timezone: "America/New_York",
  monthlyBudget: null,
  now: new Date("2026-08-01T12:00:00Z"),
};

describe("calendar report labels when an export ends before the calendar window", () => {
  it.each([
    ["MONTHLY", "July 1 - July 19", "07/01/2026 to 07/19/2026", 30],
    ["QUARTER", "July 1 - July 19", "07/01/2026 to 07/19/2026", 30],
    ["YTD", "January 1 - July 19", "01/01/2026 to 07/19/2026", 930],
  ] as const)("keeps the %s calendar start aligned with its filtered totals", (reportType: ReportType, label, fileRange, spend) => {
    const data = buildReportData({ ...options, mtdDailyRows: rows, reportType });
    expect(data.cover.dateRange).toBe(label);
    expect(data.fileDateRange).toBe(fileRange);
    expect(Number(data.campaignSlides[0].metrics.spend.replace(/[^\d.]/g, ""))).toBe(spend);
  });

  it("keeps an empty selected month in that month when all source rows are older", () => {
    const data = buildReportData({ ...options, mtdDailyRows: rows.slice(0, 1), reportType: "MONTHLY" });
    expect(data.isPaused).toBe(true);
    expect(data.cover.dateRange).toBe("July 1 - July 31");
    expect(data.fileDateRange).toBe("07/01/2026 to 07/31/2026");
  });
});
