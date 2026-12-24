import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { renderDayBreakdownPptx } from "../../pptx/render";
import { parseCsvText } from "../parse-csv";
import { buildDayBreakdownReportData } from "../day-breakdown-report-data";
import { buildComparisonReportData, buildReportData } from "../report-data";
import { buildHistoricalReportData } from "../historical-report-data";
import { buildDayBreakdownShareReportData } from "../share-report";
import { aggregateDynamicMetrics } from "../dynamic-metrics";
import { aggregateReachAcrossCampaigns } from "../reach-aggregation";
import { buildVisualChartSlideModel } from "../visual-chart-slide";
import { reconcileComparisonReportWithCsv, reconcileDayBreakdownReportWithCsv } from "../csv-report-reconciliation";

const header = "Campaign name,Day,Amount spent (INR),Results,Result type,Reach,Impressions,Clicks (all),Frequency";
const source = parseCsvText([header, ...Array.from({length: 61}, (_, i) => {
  const date = new Date(Date.UTC(2026, 7, i + 1)).toISOString().slice(0, 10);
  return `A,${date},100,2,Website leads,500,1000,40,2\nB,${date},30,0,Website leads,250,500,10,2`;
})].join("\n"));
const range = { startIso: "2026-09-29", endIso: "2026-09-30" };
const base = {
  accountName: "Audit",
  timezone: "Asia/Kolkata",
  currencySymbol: "₹",
  monthlyBudget: null,
  mtdDailyRows: source.rows,
  csvHeaders: source.headers,
  now: new Date("2026-10-01T08:00:00Z"),
};

describe("overlapping campaign audiences", () => {
  it("keeps daily and selected-period reach unavailable without changing additive results", async () => {
    const report = buildDayBreakdownReportData({ ...base, dateRange: range, dailyMetricKeys: ["frequency"] });
    const share = buildDayBreakdownShareReportData(report);
    expect(share.historicalComparisonRows?.map(row => row.reach)).toEqual(["N/A", "N/A"]);
    expect(report.dayRows[0]).toMatchObject({
      spend: "₹130", ctr: "3.33%", cpc: "₹2.60",
      resultColumns: [{ value: "2", cprValue: "₹65.00" }],
    });
    expect(share.dailyPresentation?.summaryPages.flat().find(m => m.key === "reach")?.value).toBe("N/A");
    expect(share.dailyPresentation?.note).toMatch(/overlap/);
    expect(reconcileDayBreakdownReportWithCsv({ report, mtdDailyRows: source.rows, selectedCampaigns: null, currencySymbol: "₹" }).status).toBe("ok");
    const zip = await JSZip.loadAsync(await renderDayBreakdownPptx({templateBuffer: readFileSync("templates/dark.pptx"), data:report}));
    const table = await zip.file("ppt/slides/slide3.xml")!.async("string");
    expect(table).toContain(">N/A<");
    expect(table).not.toContain(">750<");
    expect(table).toContain("₹65.00");
  });
  it("preserves each exact campaign value without using the sum as an account-level reach", () => {
    const data = buildReportData({ ...base, reportType: "MONTHLY", metaCampaignPeriodReach: {byRangeKey:{"2026-09-01:2026-09-30":{a:1800,b:800}}} });
    expect(data.campaignSlides.map(slide => slide.metrics.reach)).toEqual(["1,800","800"]);
    expect(data.campaignSlides[1].metrics.cpr).toBe("N/A");
    expect(data.mtdRow.reach).toBe("N/A");
    expect(data.mtdRow.accounting?.["WEBSITE LEADS"]).toEqual({spendBasis:3900,resultCount:60,rate:65});
    expect(buildHistoricalReportData({...base,monthCount:2}).slides.filter(s => s.isMonthTotal).map(s => s.metrics.reach)).toEqual(["N/A","N/A"]);
  });
  it("never calculates combined reach cost or frequency across two Reach campaigns", () => {
    const rows = source.rows.map(row => ({...row,result_type:"Reach",results:"0"}));
    const objective = {resultLabel:"REACH", costLabel:"COST PER 1K REACH"};
    const data = buildReportData({...base,mtdDailyRows:rows,reportType:"MONTHLY",campaignObjectives:{A:objective,B:objective}});
    expect(data.mtdRow.resultColumns).toEqual([{label:objective.resultLabel,costLabel:objective.costLabel,value:"N/A",cprValue:"N/A"}]);
    expect(data.mtdRow.accounting?.REACH).toBeUndefined();
    expect(data.campaignSlides[0].avgFreq).toBeGreaterThan(0);
    const metrics = aggregateDynamicMetrics(rows.slice(-2), [
      {key:"frequency",csvName:"Frequency",format:"ratio"},
      {key:"cost_per_1k_reached",csvName:"Cost per 1,000 people reached",format:"currency",perUnitOf:"reach",perUnitScale:1000},
    ], "meta");
    expect(metrics.frequency).toBeNaN();
    expect(metrics.cost_per_1k_reached).toBeNaN();
    const chart = buildVisualChartSlideModel(data.chart!, base.currencySymbol);
    expect(chart.summaryLine).toMatch(/overlap/);
    expect(chart.summaryLine).not.toMatch(/Total Reach|Cost Per 1K Reach/i);
    expect(chart.resultBars.every(bar => bar.resultsSharePct === null)).toBe(true);
  });
  it("does not store an invented comparison reach total or a percentage change", () => {
    const report = buildComparisonReportData({...base,periodA:range,periodB:{startIso:"2026-09-27",endIso:"2026-09-28"}});
    expect(report.totals.metricsA.reach).toEqual({value:null,formatted:"N/A"});
    expect(report.totals.changes.reach.percent).toBeNull();
    expect(report.totals.metricsA.cpr.value).toBe(65);
  });
  it("checks spend without manufacturing an aggregate Reach objective in comparisons", () => {
    const objective = {resultLabel:"REACH",costLabel:"COST PER 1K REACH"};
    const input = {...base,periodA:range,periodB:{startIso:"2026-09-27",endIso:"2026-09-28"},campaignObjectives:{A:objective,B:objective}};
    const report = buildComparisonReportData(input);
    expect(report.totals.metricsA.results.value).toBeNull();
    expect(report.totals.metricsA.cpr.value).toBeNull();
    const verify = () => reconcileComparisonReportWithCsv({...input,report,selectedCampaigns:null}).status;
    expect(verify()).toBe("ok");
    report.totals.metricsA.results.value = 1000;
    expect(verify()).toBe("mismatch");
  });
  it("preserves legacy Google additive clicks", () => {
    const rows = source.rows.slice(-2).map(row => ({...row,_sourcePlatform:"GOOGLE" as const,link_clicks:"7"}));
    expect(aggregateReachAcrossCampaigns(rows)).toBe(14);
  });
});
