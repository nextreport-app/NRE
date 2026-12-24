import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import JSZip from "jszip";
import { XMLValidator } from "fast-xml-parser";
import {
  buildPerformanceReport,
  defaultPerformanceSections,
  reportRequestSchema,
  chartGeometry,
  dashboardReportHref,
  reportChange,
} from "../model";
import { renderPerformancePptx } from "../pptx";
import { PerformanceReportView } from "@/components/performance-report-view";
import { performanceOverviewPoints } from "../design";
import { website, search } from "./fixtures";
import fs from "node:fs";

describe("dashboard report accuracy and delivery", () => {
  it("keeps search terms out of the default shared document and file, even when the private preview has them", async () => {
    const fixture = { ...search, queries: [{ ...search.queries[0], name: "SyntheticQueryMarker" }] };
    const available = buildPerformanceReport(fixture, "search-console", "Client", [
      "overview", "pages", "queries", "trend",
    ]);
    const selection = defaultPerformanceSections(available);
    expect(selection).toEqual(["overview", "pages", "trend"]);
    const input = reportRequestSchema.parse({
      source: available.source,
      start: available.current.startIso,
      end: available.current.endIso,
      checkedAt: available.checkedAt,
      sections: selection,
    });
    const report = buildPerformanceReport(fixture, input.source, "Client", input.sections);
    expect(JSON.stringify(report)).not.toContain("SyntheticQueryMarker");
    const html = (data: typeof report) => renderToStaticMarkup(
      <PerformanceReportView data={data} shareToken="example" />,
    );
    expect(html(report)).not.toContain("SyntheticQueryMarker");
    expect(html(available)).toContain("SyntheticQueryMarker");
    const { buffer } = await renderPerformancePptx(report, "LIGHT");
    const deck = await JSZip.loadAsync(buffer);
    const xml = await Promise.all(deck.file(/\.xml$/).map(file => file.async("string")));
    expect(xml.join("").includes("SyntheticQueryMarker")).toBe(false);
  });

  it("preserves the available GA4 sections by default", () => {
    const ga = buildPerformanceReport(website, "ga4", "Client", ["overview", "channels", "trend"]);
    expect(defaultPerformanceSections(ga)).toEqual(["overview", "channels", "trend"]);
  });

  it("preserves the applied snapshot and rate deltas without fetching or inventing missing days", () => {
    const report = buildPerformanceReport(website, "ga4", "Client", [
      "overview",
      "trend",
      "channels",
    ]);
    expect(report.current).toEqual(website.currentPeriod);
    expect(report.previous).toEqual(website.previousPeriod);
    expect(
      report.sections[0].rows.find((r) => r[0] === "Engagement rate")?.[3],
    ).toBe("-8.7 percentage points");
    expect(report.trend?.points).toHaveLength(7);
    expect(report.trend?.points[0].values[0]).toBe(0);
    expect(report.trend?.points[1].values[0]).toBeNull();
    expect(chartGeometry(report.trend!.points, 0).segments).toHaveLength(2);
    expect(report.summary).toContain("27 sessions compared with 28");
  });
  it("omits unselected sections and distinguishes unavailable metrics from zero", () => {
    const report = buildPerformanceReport(
      {
        ...website,
        current: { ...website.current, sessions: null, keyEvents: null },
      },
      "ga4",
      "Client",
      ["overview"],
    );
    expect(report.trend).toBeUndefined();
    expect(report.sections).toHaveLength(1);
    expect(report.sections[0].rows.find((r) => r[0] === "Sessions")?.[1]).toBe(
      "—",
    );
    expect(report.summary).not.toContain("recorded —");
    expect(reportChange(2, 0)).toBe("New activity");
    expect(reportChange(0, 0)).toBe("No change");
  });
  it("keeps GSC selected-period tables separate from total comparisons and escapes client text", () => {
    const report = buildPerformanceReport(
      search,
      "search-console",
      "Client <script>",
      ["overview", "queries", "trend"],
    );
    expect(
      report.sections.find((s) => s.key === "queries")!.columns,
    ).not.toContain("Previous period");
    const html = renderToStaticMarkup(
      <PerformanceReportView embedded data={report} />,
    );
    expect(html).toContain("Client &lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(report.warnings.join(" ")).toContain("anonymized");
    expect(html).not.toContain("About this report");
    expect(html).toContain("Daily impressions");
  });
  it("passes exact dates and rolling/custom dashboard context into review", () => {
    const url = new URL(
      dashboardReportHref("client", "ga4", website),
      "https://nextreport.net",
    );
    expect(url.searchParams.get("start")).toBe("2026-12-01");
    expect(url.searchParams.get("checkedAt")).toBe(website.checkedAt);
    expect(url.searchParams.get("back")).toContain("period=7");
    expect(
      new URL(
        dashboardReportHref("client", "search-console", {
          ...search,
          rangeKey: "2026-12-01:2026-12-07",
        }),
        url,
      ).searchParams.get("back"),
    ).toContain("period=custom");
  });
  it.each(["LIGHT", "DARK"] as const)(
    "creates a valid %s PPTX with paginated tables and native chart paths",
    async (theme) => {
      const snapshot = {
        ...search,
        trend: [...search.trend, { ...search.trend[1], name: "2026-12-04" }],
        queries: Array.from({ length: 20 }, (_, i) => ({
          ...search.queries[0],
          name: `Query ${i} <&>`,
        })),
      };
      const report = buildPerformanceReport(
        snapshot,
        "search-console",
        "Client & Co",
        ["overview", "queries", "pages", "trend"],
      );
      const { buffer, slideCount } = await renderPerformancePptx(report, theme),
        zip = await JSZip.loadAsync(buffer);
      const files = Object.keys(zip.files).filter((n) =>
        /^ppt\/slides\/slide\d+\.xml$/.test(n),
      );
      expect(files).toHaveLength(slideCount);
      expect(slideCount).toBeGreaterThanOrEqual(9);
      let xml = "";
      for (const file of files) {
        const value = await zip.file(file)!.async("string");
        expect(XMLValidator.validate(value)).toBe(true);
        xml += value;
      }
      expect(xml).toContain("Query 19 &lt;&amp;&gt;");
      expect(xml).toContain("2026-12-01");
      expect(xml).toContain("Nov 24");
      expect(xml).toContain("Daily impressions");
      expect(xml.includes("a:custGeom")).toBe(true);
      expect(xml.includes("META ADS REPORT")).toBe(false);
      expect(xml.includes("GOOGLE SEARCH CONSOLE REPORT")).toBe(true);
      expect(xml.includes("Metric abbreviation guide")).toBe(true);
      expect(xml.includes("Click-through rate")).toBe(true);
      expect(xml.match(/<p:pic[ >]/g)!.length).toBeGreaterThan(5);
      expect(
        (await zip.file("ppt/slides/slide1.xml")!.async("string")).includes(
          "Client &amp; Co",
        ),
      ).toBe(true);
      const cover = await zip.file("ppt/slides/slide1.xml")!.async("string");
      expect(cover.includes("Reporting period")).toBe(true);
      expect(cover.includes('sz="2400"')).toBe(true);
      expect(cover.match(/<p:pic[ >]/g)).toHaveLength(2); // background and compact source badge
      expect(cover.includes('cx="482600" cy="482600"')).toBe(true);
      expect(xml.includes("About this report")).toBe(false);
      expect(xml.includes("<a:t>Impressions</a:t>")).toBe(true);
      expect(xml.includes("How often a link to your website appeared")).toBe(true);
      const slideXml = await Promise.all(files.map((file) => zip.file(file)!.async("string")));
      const metricXml = slideXml.find((s) => s.includes('cx="5537200" cy="965200"'))!;
      const metricShapes = [...metricXml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map((m) => m[0]);
      const bounds = (shape: string) => {
        const m = shape.match(/<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"/)!;
        return m.slice(1).map(Number);
      };
      const cards = metricShapes.filter((s) => s.includes('cx="5537200"') && s.includes('cy="965200"')).map(bounds);
      const values = metricShapes.filter((s) => s.includes('sz="2400"')).map(bounds);
      expect(values.length).toBeGreaterThan(0);
      for (const [x, y, w, h] of values) {
        expect(cards.some(([cx, cy, cw, ch]) => x >= cx && y >= cy && x + w <= cx + cw && y + h <= cy + ch)).toBe(true);
      }
      expect(xml.includes('sz="1400"')).toBe(true);
      expect(xml).not.toContain("NaN");
      expect(xml).not.toContain("undefined");
      fs.writeFileSync(
        `/tmp/dashboard-search-report-${theme.toLowerCase()}.pptx`,
        buffer,
      );
    },
  );
  it("keeps summary wording and decimal figures intact when making takeaway pointers", () => {
    const summary = "CTR was 10.43% versus 13.92% previously. " + "Long sentence with preserved words and numbers 123.45 ".repeat(12);
    const points = performanceOverviewPoints(summary);
    expect(points.length).toBeGreaterThan(2);
    expect(points.join(" ")).toBe(summary.trim());
    expect(points.every((point) => point.length <= 210)).toBe(true);
  });
  it("can render a 90-day custom chart with all-zero and missing observations", async () => {
    const report = buildPerformanceReport(website, "ga4", "Client", ["trend"]);
    report.current = { startIso: "2026-09-01", endIso: "2026-11-29" };
    report.trend!.points = Array.from({ length: 90 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10),
      values: [i === 30 ? null : 0, null],
    }));
    const result = await renderPerformancePptx(report, "LIGHT");
    expect(result.buffer.byteLength).toBeGreaterThan(1000);
    expect(result.slideCount).toBe(2 + Math.ceil(performanceOverviewPoints(report.summary).length / 4) + report.trend!.series.length);
  });
});

it("generates the GA4 deck from reviewed metrics and selected breakdowns", async () => {
  const data = buildPerformanceReport(website, "ga4", "Client", [
    "overview",
    "channels",
    "pages",
    "trend",
    "countries",
    "devices",
  ]);
  const { buffer, slideCount } = await renderPerformancePptx(data, "LIGHT");
  const zip = await JSZip.loadAsync(buffer);
  let text = "";
  for (const n of Object.keys(zip.files).filter((n) =>
    /^ppt\/slides\/slide\d+\.xml$/.test(n),
  ))
    text += await zip.file(n)!.async("string");
  expect(text).toContain("Audience &amp; engagement");
  expect(text).toContain("Organic Search");
  expect(text).toContain("Daily sessions");
  expect(text).toContain("-8.7 percentage points");
  expect(slideCount).toBeGreaterThan(7);
  fs.writeFileSync("/tmp/dashboard-ga4-report-light.pptx", buffer);
});
