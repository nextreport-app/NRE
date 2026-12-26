import { buildReportData } from "../../nre/report-data";
import { buildShareReportData } from "../../nre/share-report";
import { parseMtdCsvForAdPlatform } from "../../nre/tiktok-columns";

// Use the actual saved report layout, including the empty comparison row.
export function metaMonthlyShare() {
  const csv = `Campaign name,Day,Amount spent (USD),Impressions,Reach,Link clicks,Results,Result type
Hidden campaign,2024-02-01,200,900,400,15,9,Website leads
Hidden campaign,2024-02-29,64.82,156,80,5,2,Website leads`;
  const data = buildReportData({
    accountName: "Example",
    timezone: "Asia/Kolkata",
    currencySymbol: "$",
    monthlyBudget: null,
    now: new Date("2024-03-01T12:00:00Z"),
    mtdDailyRows: parseMtdCsvForAdPlatform(Buffer.from(csv), "META").rows,
    reportType: "MONTHLY",
    platform: "META",
  });
  return buildShareReportData(data, new Map());
}
