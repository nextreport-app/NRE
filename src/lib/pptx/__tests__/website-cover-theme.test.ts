import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { expect, it } from "vitest";
import { buildWebsiteReportData, emptyGa4OverviewTotals } from "../../nre/website-report-data";
import { renderWebsitePptx } from "../render";

it.each([
  ["ga4-light.pptx", true, "0d1b2e"],
  ["ga4-dark.pptx", false, "FFFFFF"],
] as const)("keeps the GA4 cover headline legible in %s", async (file, isLightTemplate, color) => {
  const data = buildWebsiteReportData({
    propertyId: "fixture",
    propertyName: "Audit Site",
    dateRangeLabel: "July 13 - July 19",
    currencySymbol: "$",
    current: emptyGa4OverviewTotals(),
    channels: [],
    topPages: [],
  });
  const buffer = await renderWebsitePptx({
    templateBuffer: readFileSync(`templates/${file}`),
    data,
    accountName: "Audit Client",
    isLightTemplate,
  });
  const zip = await JSZip.loadAsync(buffer);
  const cover = await zip.file("ppt/slides/slide1.xml")!.async("string");
  const headline = [...cover.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].find(shape => shape[0].includes("Audit Client"))?.[0];
  expect(headline).toBeDefined();
  expect(headline).toContain(`srgbClr val="${color}"`);
  expect(cover).toContain("Google Analytics 4");
  expect(cover).not.toContain("META ADS REPORT");
  expect(cover).not.toContain("{{");
}, 30_000);
