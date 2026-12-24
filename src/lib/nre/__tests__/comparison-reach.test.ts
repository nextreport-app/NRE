import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { ShareComparisonReportView } from "@/components/share-comparison-report-view";
import { renderComparisonPptx } from "@/lib/pptx/render";
import { reconcileComparisonReportWithCsv } from "../csv-report-reconciliation";
import { parseCsvText } from "../parse-csv";
import { buildComparisonReportData } from "../report-data";
import { buildShareComparisonReportData } from "../share-comparison-report";

const unavailable = { value: null, formatted: "N/A" };
const noChange = { percent: null, direction: "flat" };

function fixture(reach?: string[], reachGoal = false) {
  const header = "Campaign name,Day,Amount spent (INR),Impressions,Results,Result type,Frequency,\"Cost per 1,000 Meta accounts reached\"";
  const rows = [1, 2, 3, 4].map((day, i) =>
    "Demo,2026-12-0" + day + ",30,250,2,Leads (form),2,300" + (reach ? "," + reach[i] : ""),
  );
  const parsed = parseCsvText([header + (reach ? ",Reach" : ""), ...rows].join("\n"));
  const input = {
    accountName: "Demo",
    timezone: "UTC",
    currencySymbol: "₹",
    periodA: { startIso: "2026-12-03", endIso: "2026-12-04" },
    periodB: { startIso: "2026-12-01", endIso: "2026-12-02" },
    mtdDailyRows: parsed.rows,
    csvHeaders: parsed.headers,
    comparisonMetricKeys: ["frequency", "impressions", "cost_per_1k_reached"],
    campaignObjectives: reachGoal ? { Demo: { resultLabel: "REACH", costLabel: "COST PER 1K REACH" } } : undefined,
  };
  const report = buildComparisonReportData(input);
  const verify = () => reconcileComparisonReportWithCsv({ ...input, report, selectedCampaigns: null }).status;
  return { report, verify, input };
}

describe("Meta comparison reach", () => {
  it.each([
    { name: "no reach column", cells: undefined },
    { name: "empty cells", cells: ["", " ", "", ""] },
    { name: "missing markers", cells: ["—", "-", "N/A", "n/a"] },
  ])("retains leads and spend without fabricating reach for $name", ({ cells }) => {
    const { report, verify } = fixture(cells);
    for (const scope of [report.campaigns[0], report.totals]) {
      expect(scope.metricsA.reach).toEqual(unavailable);
      expect(scope.metricsB.reach).toEqual(unavailable);
      expect(scope.changes.reach).toEqual(noChange);
      expect(scope.metricsA).toMatchObject({ spend: { value: 60 }, results: { value: 4 }, cpr: { value: 15 } });
    }
    expect(verify()).toBe("ok");
    report.totals.metricsA.reach = { value: 0, formatted: "0" };
    expect(verify()).toBe("mismatch");
  });

  it("keeps the complete period when the other period has one missing observation", () => {
    const { report, verify } = fixture(["100", "100", "100", ""]);
    const campaign = report.campaigns[0];
    for (const scope of [campaign, report.totals]) {
      expect(scope.metricsA.reach).toEqual(unavailable);
      expect(scope.metricsB.reach).toEqual({ value: 133, formatted: "133", estimated: true });
      expect(scope.changes.reach).toEqual(noChange);
    }
    const extras = new Map(campaign.additionalMetrics?.map(m => [m.key, m]));
    expect(extras.get("frequency")).toMatchObject({ valueA: null, valueB: 500 / 133, percent: null });
    expect(extras.get("cost_per_1k_reached")).toMatchObject({ valueA: null, valueB: 60 / 133 * 1000, percent: null });
    expect(extras.get("impressions")).toMatchObject({ valueA: 500, valueB: 500, percent: 0 });
    expect(verify()).toBe("ok");
  });

  it("does not let another campaign supply the missing reach", () => {
    const { input } = fixture(["100", "100", "100", ""]);
    const complete = fixture(["100", "100", "100", "100"]).input.mtdDailyRows;
    const report = buildComparisonReportData({
      ...input,
      mtdDailyRows: [...input.mtdDailyRows, ...complete.map(r => ({ ...r, campaign_name: "Other" }))],
    });
    expect(report.campaigns.find(c => c.campaignName === "Demo")?.metricsA.reach).toEqual(unavailable);
    expect(report.campaigns.find(c => c.campaignName === "Other")?.metricsA.reach.value).toBe(133);
    expect(report.totals.metricsA.reach).toEqual(unavailable);
    expect(report.totals.metricsB.reach).toEqual(unavailable);
  });

  it("distinguishes an unobserved period from genuine exported zeros and a new positive value", () => {
    const { input, report } = fixture(["0", "0", "0", "0"]);
    expect(report.totals.metricsA.reach.value).toBe(0);
    expect(report.totals.changes.reach).toEqual({ percent: 0, direction: "flat" });
    const current = fixture(["0", "0", "100", "100"]).report;
    expect(current.totals.changes.reach).toEqual({ percent: null, direction: "new" });
    const absent = buildComparisonReportData({ ...input, mtdDailyRows: input.mtdDailyRows.slice(2) });
    expect(absent.totals.metricsB.reach).toEqual(unavailable);
    expect(absent.totals.changes.reach).toEqual(noChange);
  });

  it("checks a Reach objective using the complete period estimate and cost per thousand only", () => {
    const { report, verify } = fixture(["100", "100", "", "100"], true);
    for (const scope of [report.campaigns[0], report.totals]) {
      expect(scope.metricsA.results).toEqual(unavailable);
      expect(scope.metricsA.cpr).toEqual(unavailable);
      expect(scope.metricsB.results.value).toBe(133);
      expect(scope.metricsB.cpr.value).toBeCloseTo(60000 / 133);
      expect(scope.changes.results).toEqual(noChange);
      expect(scope.changes.cpr).toEqual(noChange);
    }
    expect(report.campaigns[0].narrative?.summary).not.toContain("0 reach");
    expect(verify()).toBe("ok");
    report.totals.metricsB.cpr.value = 60 / 133;
    expect(verify()).toBe("mismatch");
  });

  it("preserves observed zero when reach is the primary objective", () => {
    const { report, verify } = fixture(["100", "100", "0", "0"], true);
    expect(report.totals.metricsA.reach.value).toBe(0);
    expect(report.totals.metricsA.results.value).toBe(0);
    expect(report.totals.metricsA.cpr.formatted).toBe("—");
    expect(report.totals.changes.reach.percent).toBe(-100);
    expect(report.totals.changes.results.percent).toBe(-100);
    expect(report.totals.changes.cpr).toEqual(noChange);
    expect(verify()).toBe("ok");
  });

  it("keeps an incomplete Reach objective unavailable in the PowerPoint account summary", async () => {
    const { report } = fixture(["100", "100", "", "100"], true);
    const zip = await JSZip.loadAsync(await renderComparisonPptx({
      templateBuffer: readFileSync("templates/dark.pptx"), data: report,
    }));
    const slides = await Promise.all(zip.file(/^ppt\/slides\/slide\d+\.xml$/).map(slide => slide.async("string")));
    const summary = slides.find(xml => xml.includes("CAMPAIGN COMPARISON SUMMARY"))!;
    const text = summary.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("TOTAL — ALL CAMPAIGNS N/A 133 N/A");
    expect(text).toContain("TOTAL — ALL CAMPAIGNS N/A ₹451.13 N/A");
  });

  it.each(["dark.pptx", "meta-ads-light.pptx"])("renders unavailable values and changes in the browser and %s", async template => {
    const { report } = fixture();
    const share = buildShareComparisonReportData(report, "META", {});
    const html = renderToStaticMarkup(createElement(ShareComparisonReportView, { data: share, isPrint: true }))
      .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(html.match(/Reach N\/A N\/A Reach N\/A/g)).toHaveLength(2);
    const zip = await JSZip.loadAsync(await renderComparisonPptx({
      templateBuffer: readFileSync("templates/" + template), data: report, isLightTemplate: template.includes("light"),
    }));
    const slides = await Promise.all(zip.file(/^ppt\/slides\/slide\d+\.xml$/).map(slide => slide.async("string")));
    expect(slides.join(" ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain("REACH N/A REACH N/A N/A");
  });
});

describe.each(["dark.pptx", "meta-ads-light.pptx"])("comparison cost units in %s", template => {
  const reach = [
    "Amber,2026-12-23,100,500,Reach,600,500",
    "Amber,2026-12-22,50,500,Reach,650,500",
  ];

  async function render(rows: string[]) {
    const parsed = parseCsvText([
      "Campaign name,Day,Amount spent (INR),Results,Result type,Impressions,Reach",
      ...rows,
    ].join("\n"));
    const report = buildComparisonReportData({
      accountName: "Demo", timezone: "UTC", currencySymbol: "₹",
      mtdDailyRows: parsed.rows, csvHeaders: parsed.headers,
      periodA: { startIso: "2026-12-23", endIso: "2026-12-23" },
      periodB: { startIso: "2026-12-22", endIso: "2026-12-22" },
    });
    const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const html = text(renderToStaticMarkup(createElement(ShareComparisonReportView, {
      data: buildShareComparisonReportData(report, "META", {}), isPrint: true,
    })));
    const zip = await JSZip.loadAsync(await renderComparisonPptx({
      templateBuffer: readFileSync("templates/" + template), data: report, isLightTemplate: template.includes("light"),
    }));
    const slides = await Promise.all(zip.file(/^ppt\/slides\/slide\d+\.xml$/).map(slide => slide.async("string")));
    const summary = text(slides.find(s => s.includes("CAMPAIGN COMPARISON SUMMARY"))!);
    return { html, account: html.split("Account totals")[1], summary };
  }

  it("shows one audience row per section and the same per-thousand rate on both surfaces", async () => {
    const { html, account, summary } = await render(reach);
    expect(html.match(/reach 500/gi)).toHaveLength(4);
    expect(account).not.toContain("Results 500");
    expect(account).toContain("COST PER 1K REACH ₹200.00 +100% ↑ COST PER 1K REACH ₹100.00");
    expect(summary).toContain("TOTAL — ALL CAMPAIGNS ₹200.00 ₹100.00");
    expect(summary).toContain("spend × 1,000 ÷ results");
    expect(summary).not.toContain("Cost per result = spend ÷ results");
  });

  it("keeps units on individual rows for mixed objectives and omits a blended rate", async () => {
    const { account, summary } = await render([...reach,
      "Blue,2026-12-23,65,4,Leads (form),800,0",
      "Blue,2026-12-22,40,2,Leads (form),500,",
    ]);
    expect(summary).toContain("Amber · COST PER 1K REACH ₹200.00 ₹100.00");
    expect(summary).toContain("Blue · COST PER LEAD ₹16.25 ₹20.00");
    expect(summary.match(/TOTAL — ALL CAMPAIGNS N\/A N\/A N\/A/g)).toHaveLength(2);
    expect(account).toContain("Ad Spend ₹165");
    expect(account).not.toContain("₹200.00");
  });

  it("keeps overlapping Reach objectives separate", async () => {
    const { account, summary } = await render([...reach, ...reach.map(row => row.replace("Amber", "Blue"))]);
    expect(account).toContain("Ad Spend ₹200 ");
    expect(account).not.toContain("COST PER 1K REACH");
    expect(summary).toContain("Campaign reach can overlap");
    expect(summary.match(/TOTAL — ALL CAMPAIGNS N\/A N\/A N\/A/g)).toHaveLength(2);
  });
});
