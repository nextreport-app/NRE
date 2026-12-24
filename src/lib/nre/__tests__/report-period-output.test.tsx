import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ShareReportView } from "@/components/share-report-view";
import { renderDayBreakdownPptx, renderHistoricalPptx } from "../../pptx/render";
import { getRowDate } from "../columns";
import { buildDayBreakdownReportData } from "../day-breakdown-report-data";
import { buildHistoricalReportData } from "../historical-report-data";
import { parseCsvText } from "../parse-csv";
import { buildReportData } from "../report-data";
import { buildHistoricalShareReportData, buildShareReportData } from "../share-report";

const days = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2025, 9, i + 1)).toISOString().slice(0, 10));
const source = parseCsvText([
  "Campaign name,Day,Amount spent (INR),Results,Result type,Impressions,Reach,Clicks (all)",
  ...days.map(date => `A,${date},100,2,Website leads,1000,500,40`),
].join("\n"));
const base = {
  accountName: "Period test",
  currencySymbol: "₹",
  timezone: "Asia/Kolkata",
  monthlyBudget: null,
  mtdDailyRows: source.rows,
  now: new Date("2026-10-01T08:00:00Z"),
};
const historical = buildHistoricalReportData({ ...base, monthCount: 12 });

describe("report period labels and pagination", () => {
  it.each(["light", "dark"])("keeps the full year of monthly totals on readable %s slides", async theme => {
    const light = theme === "light";
    const bytes = await renderHistoricalPptx({
      templateBuffer: readFileSync(light ? "templates/meta-ads-light.pptx" : "templates/dark.pptx"),
      isLightTemplate: light,
      data: { ...historical, slides: [], adSetSlides: [], monthlyCharts: [] },
      shareVisibility: { cover: false, metricGuide: false, overview: false, combinedTotal: true, campaigns: {}, adSets: {} },
    });
    const zip = await JSZip.loadAsync(bytes);
    const pages = zip.file(/^ppt\/slides\/slide\d+\.xml$/);
    expect(pages).toHaveLength(2);
    for (const [i, file] of pages.entries()) {
      const xml = await file.async("string");
      expect(xml).toContain(`MULTI-MONTH PERFORMANCE OVERVIEW (${i + 1}/2)`);
      expect(xml.match(/<a:tr\b/g)).toHaveLength(7); // header and six months
      expect(xml).toContain("campaign audiences may overlap");
      for (const row of historical.comparisonRows.slice(i * 6, i * 6 + 6)) {
        expect(xml).toContain(`>${row.monthLabel}<`);
      }
    }
  });

  it.each(["daily", "historical"])("renders only the final observation when the last %s page has one row", async kind => {
    const templateBuffer = readFileSync("templates/dark.pptx");
    const bytes = kind === "daily"
      ? await renderDayBreakdownPptx({
          templateBuffer,
          data: buildDayBreakdownReportData({ ...base, dateRange: { startIso: "2026-09-22", endIso: "2026-09-30" } }),
        })
      : await renderHistoricalPptx({
          templateBuffer,
          data: { ...historical, slides: [], adSetSlides: [], monthlyCharts: [], comparisonRows: historical.comparisonRows.slice(-7) },
        });
    const zip = await JSZip.loadAsync(bytes);
    const slides = await Promise.all(zip.file(/^ppt\/slides\/slide\d+\.xml$/).map(file => file.async("string")));
    const tables = slides.filter(xml => xml.includes("<a:tbl>"));
    expect(tables).toHaveLength(2);
    expect(tables[1]).toContain(kind === "daily" ? "Sep 30, 2026" : "September 2026");
    expect(tables[1]).not.toContain("{{");
    expect(tables[1].match(/<a:tr\b/g)).toHaveLength(2);
  });

  it.each(["share", "print"] as const)("labels the actual periods in %s mode", mode => {
    const date = "2026-09-14";
    const single = buildReportData({
      ...base,
      reportType: "DAILY",
      mtdDailyRows: source.rows.filter(row => getRowDate(row) === date),
      weeklyRange: { startIso: date, endIso: date },
    });
    const share = buildShareReportData(single, new Map(), base.now);
    const html = renderToStaticMarkup(<ShareReportView data={share} mode={mode} />);
    expect(html).toContain("₹100");
    expect(html).toContain("SINGLE-DAY PERFORMANCE REPORT");
    expect(html).toContain("Single-Day Performance Totals");
    expect(html).toContain(">Date</th>");
    expect(html).not.toMatch(/Yesterday Performance Report|Monthly Campaign Performance Overview/i);
    const months = buildHistoricalShareReportData(historical, new Map(), base.now);
    const full = renderToStaticMarkup(<ShareReportView data={months} mode={mode} />);
    expect(full).toContain("Multi-Month Performance Overview");
    expect(full).not.toContain("Monthly Campaign Performance Overview");
  });
});
