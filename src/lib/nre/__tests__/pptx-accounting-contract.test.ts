import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import JSZip from "jszip";
import { parseCsvText } from "../parse-csv";
import { defaultMetaSelection, splitMetricsForSlides } from "../available-metrics";
import { buildReportData, redundantImpressionColumns } from "../report-data";
import { renderPptx } from "../../pptx/render";

const cases = [
  { name: "ThruPlay with secondary video counts", columns: "ThruPlays,3-second video plays", values: "50,100", type: "ThruPlay", results: 2, label: "THRUPLAYS", rate: "$50.00" },
  { name: "two-second video goal", columns: "2-second continuous video plays,ThruPlays", values: "50,100", type: "2-second continuous video plays", results: 2, label: "2-SECOND VIDEO VIEWS", rate: "$50.00" },
  { name: "checkout", columns: "Initiate checkout,Cost per initiate checkout", values: "2,50", type: "Initiate checkout", results: 2, label: "INITIATE CHECKOUT", rate: "$50.00" },
  { name: "purchases with secondary leads", columns: "Purchases,Website leads", values: "2,1", type: "Website purchases", results: 2, label: "PURCHASES", rate: "$50.00" },
  { name: "impressions CPM", columns: "Purchases,Website leads", values: "0,0", type: "Impressions", results: 10000, label: "IMPRESSIONS", rate: "$10.00" },
];

describe.each(["dark.pptx", "meta-ads-light.pptx"])("source figures survive %s rendering", template => {
  it("keeps three campaign objectives and their rates in separate PPTX table columns", async () => {
    const rows = parseCsvText(readFileSync(resolve(__dirname, "fixtures/mixed-three-objectives.csv"), "utf8")).rows;
    const data = buildReportData({ accountName: "Mixed objectives", currencySymbol: "$", timezone: "UTC", monthlyBudget: null, mtdDailyRows: rows, now: new Date("2026-10-03T12:00:00Z"), weeklyRange: { startIso: "2026-10-01", endIso: "2026-10-02" } });
    const zip = await JSZip.loadAsync(await renderPptx({ templateBuffer: readFileSync(resolve(process.cwd(), "templates", template)), data, currencySymbol: "$", isLightTemplate: template.includes("light") }));
    const tables: string[] = [];
    for (const path of Object.keys(zip.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))) {
      const xml = await zip.file(path)!.async("string");
      const table = xml.match(/<a:tbl>[\s\S]*?<\/a:tbl>/)?.[0];
      if (table) tables.push(table);
    }
    expect(tables).toHaveLength(1);
    const cells = [...tables[0].matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)].map(row => [...row[0].matchAll(/<a:tc\b[\s\S]*?<\/a:tc>/g)].map(cell => [...cell[0].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(text => text[1]).join("")));
    for (const [label, count, rate] of [["FORM LEADS", "10", "$12.00"], ["LINK CLICKS", "20", "$2.00"], ["PURCHASES", "2", "$50.00"]]) {
      const index = cells[0].indexOf(label);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(cells[1][index]).toBe(count);
      expect(cells[1][index + 1]).toBe(rate);
    }
  }, 60_000);
  it.each(cases)("writes the expected $name count and rate into actual table cells", async example => {
    const csv = `Campaign name,Ad set name,Day,Result type,Results,Amount spent (USD),Reach,Impressions,${example.columns}\nCampaign A,Set A,2026-10-01,${example.type},${example.results},100,100,10000,${example.values}`;
    const data = buildReportData({ accountName: "Accounting acceptance", currencySymbol: "$", timezone: "UTC", monthlyBudget: null, mtdDailyRows: parseCsvText(csv).rows, now: new Date("2026-10-03T12:00:00Z"), weeklyRange: { startIso: "2026-10-01", endIso: "2026-10-02" } });
    const buffer = await renderPptx({ templateBuffer: readFileSync(resolve(process.cwd(), "templates", template)), data, currencySymbol: "$", isLightTemplate: template.includes("light") });
    const zip = await JSZip.loadAsync(buffer);
    const tables: string[] = [];
    for (const path of Object.keys(zip.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))) {
      const xml = await zip.file(path)!.async("string");
      const table = xml.match(/<a:tbl>[\s\S]*?<\/a:tbl>/)?.[0];
      if (table) tables.push(table);
    }
    expect(tables).toHaveLength(1);
    const rows = [...tables[0].matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)].map(match => [...match[0].matchAll(/<a:tc\b[\s\S]*?<\/a:tc>/g)].map(cell => [...cell[0].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(text => text[1]).join("")));
    if (example.label === "IMPRESSIONS") {
      const campaign = await zip.file("ppt/slides/slide2.xml")!.async("string");
      expect(campaign.match(/<a:t>IMPRESSIONS<\/a:t>/gi)).toHaveLength(1);
      expect(campaign).toContain(example.rate);
      expect(rows[0].filter(cell => /^impressions$/i.test(cell))).toHaveLength(1);
      expect(rows[0]).toHaveLength(7);
      expect(rows[1][rows[0].indexOf("CPM")]).toBe(example.rate);
    }
    expect(rows[0]).toContain(example.label);
    expect(rows[1]).toContain(example.results.toLocaleString("en-US"));
    expect(rows[1]).toContain(example.rate);
  }, 30_000);
});


it("keeps distinct denominators and mixed objectives in the browser and deck", () => {
  const header = ["Month", "Spend", "Reach", "Impressions", "CTR", "CPC", "IMPRESSIONS", "CPM"];
  const row = ["April", "$10", "5", "100", "2%", "$5", "100", "$100"];
  expect(redundantImpressionColumns(header, [row])).toEqual([3]);
  expect(redundantImpressionColumns(header, [row, [...row.slice(0, 6), "50", "$200"]])).toEqual([]);
  expect(redundantImpressionColumns([...header, "LEADS", "CPL"], [row])).toEqual([]);
});

it("shows Impressions and CPM once for wizard defaults and saved Results aliases", () => {
  const initial = defaultMetaSelection("IMPRESSIONS", "CPM", ["Amount spent (INR)", "Impressions", "Clicks (all)", "Reach"]);
  expect(initial.map(m => m.key)).toContain("cpm");
  expect(initial.filter(m => /^impressions$/i.test(m.label))).toHaveLength(1);
  const alias = { ...initial[0], key: "results", label: "IMPRESSIONS" };
  expect(splitMetricsForSlides([...initial, alias], [], "IMPRESSIONS").flat()).toEqual(initial);
});
