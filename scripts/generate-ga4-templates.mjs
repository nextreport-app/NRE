#!/usr/bin/env node
/**
 * Builds GA4-branded template assets (dark and light only).
 *
 * Usage: node scripts/generate-ga4-templates.mjs
 */

import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "templates");

/** Native, editable Analytics artwork; no inherited Facebook image or enlarged raster logo. */
function ga4Artwork(isLight) {
  const emu = value => Math.round(value * 12700);
  let id = 100;
  const shape = (x, y, w, h, fill, geometry = "roundRect", stroke = fill, radius = 50000) =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${++id}" name="Analytics artwork ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm>` +
    `<a:prstGeom prst="${geometry}"><a:avLst><a:gd name="adj" fmla="val ${radius}"/></a:avLst></a:prstGeom>` +
    `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="${stroke}"/></a:solidFill></a:ln></p:spPr>` +
    `<p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody></p:sp>`;
  const card = shape(530, 110, 370, 300, isLight ? "FFFFFF" : "111F35", "roundRect", isLight ? "CBD5E1" : "1E3A5F", 6000);
  const bars = shape(610, 280, 42, 42, "E8710A", "ellipse") + shape(674, 224, 42, 98, "E8710A") + shape(738, 160, 42, 162, "E8710A");
  const label = `<p:sp><p:nvSpPr><p:cNvPr id="${++id}" name="Analytics platform"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${emu(550)}" y="${emu(350)}"/><a:ext cx="${emu(330)}" cy="${emu(32)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>` +
    `<p:txBody><a:bodyPr wrap="none" anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="2200" b="1"><a:solidFill><a:srgbClr val="${isLight ? "0D1B2E" : "FFFFFF"}"/></a:solidFill><a:latin typeface="Arial"/></a:rPr><a:t>Google Analytics 4</a:t></a:r></a:p></p:txBody></p:sp>`;
  return card + bars + label;
}

function patchGa4Cover(xml, isLight) {
  const withLabels = xml.replace(/<p:sp>[\s\S]*?<\/p:sp>/g, block => {
    const text = [...block.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(match => match[1]).join(" ");
    const replacement = /Meta\s+ADS/.test(text) ? "{{CLIENT_HEADLINE}}" : /PRESENTED\s+TO/.test(text) ? "GOOGLE ANALYTICS" : null;
    if (!replacement) return block;
    let first = true;
    return block.replace(/<a:t>[^<]*<\/a:t>/g, () => {
      const value = first ? replacement : "";
      first = false;
      return `<a:t>${value}</a:t>`;
    });
  });
  return withLabels
    .replace(/<p:pic>[\s\S]*?<\/p:pic>/g, block => block.includes('r:embed="rId3"') ? "" : block)
    .replace("</p:spTree>", ga4Artwork(isLight) + "</p:spTree>");
}

async function writePptx(sourcePath, outFile, { isLight = false }) {
  const zip = await JSZip.loadAsync(fs.readFileSync(sourcePath));
  const outZip = new JSZip();

  for (const [name, file] of Object.entries(zip.files)) {
    if (file.dir) continue;
    if (name === "ppt/media/image3.png") continue;
    let data = await file.async("nodebuffer");
    if (name.endsWith(".xml") || name.endsWith(".rels")) {
      let text = data.toString("utf8");
      if (name === "ppt/slides/slide1.xml") {
        text = patchGa4Cover(text, isLight);
      }
      if (name === "ppt/slides/_rels/slide1.xml.rels") {
        text = text.replace(/<Relationship\b(?=[^>]*\bTarget="\.\.\/media\/image3\.png")[^>]*\/>/g, "");
      }
      data = Buffer.from(text, "utf8");
    }
    outZip.file(name, data);
  }

  const outPath = path.join(OUT_DIR, outFile);
  fs.writeFileSync(outPath, await outZip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log(`Wrote ${outPath}`);
}

async function main() {
  const darkSrc = path.join(OUT_DIR, "dark.pptx");
  const lightSrc = path.join(OUT_DIR, "meta-ads-light.pptx");
  if (!fs.existsSync(darkSrc) || !fs.existsSync(lightSrc)) {
    console.error("Missing dark.pptx or meta-ads-light.pptx — run from repo root after Meta templates exist.");
    process.exit(1);
  }

  await writePptx(darkSrc, "ga4-dark.pptx", { isLight: false });
  await writePptx(lightSrc, "ga4-light.pptx", { isLight: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
