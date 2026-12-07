import JSZip from "jszip";
import sharp from "sharp";
import { posix } from "node:path";
import { XMLParser } from "fast-xml-parser";
import {
  explicitSlideBackground,
  resolveMasterBackgroundColor,
} from "./explicit-background";

/** Prepare only the Drive conversion copy. Preserve editable shapes and original PPTX bytes. */
export async function preparePptxForGoogleSlides(
  buffer: Buffer,
): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  const parser = new XMLParser({ ignoreAttributes: false });
  async function related(part: string, kind: string): Promise<string | null> {
    const rels = zip.file(
      posix.join(posix.dirname(part), "_rels", posix.basename(part) + ".rels"),
    );
    if (!rels) return null;
    const entries = parser.parse(await rels.async("string")).Relationships
      ?.Relationship;
    for (const entry of entries
      ? Array.isArray(entries)
        ? entries
        : [entries]
      : []) {
      if (
        entry["@_TargetMode"] === "External" ||
        !String(entry["@_Type"]).endsWith("/" + kind)
      )
        continue;
      const target = entry["@_Target"];
      if (typeof target !== "string") continue;
      const name = posix.normalize(
        target.startsWith("/")
          ? target.slice(1)
          : posix.join(posix.dirname(part), target),
      );
      if (name.startsWith("ppt/") && zip.file(name)) return name;
    }
    return null;
  }
  const backgroundColors = new Map<string, string | null>();
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    if (/^ppt\/media\/.+\.png$/i.test(name)) {
      // Strip ancillary PNG metadata and use a conventional non-interlaced RGBA/RGB PNG.
      // No resize or flatten: retain the picture's appearance and transparency.
      const bytes = await entry.async("nodebuffer");
      const png = await sharp(bytes, { limitInputPixels: 25000000 })
        .png({ compressionLevel: 6, progressive: false, palette: false })
        .toBuffer();
      zip.file(name, png);
    } else if (
      /^ppt\/(?:slides|slideMasters|slideLayouts)\/[^/]+\.xml$/.test(name)
    ) {
      let xml = await entry.async("string");
      // Empty alphaModFix is an identity effect. Avoid importer-dependent handling of it.
      xml = xml.replace(/<a:alphaModFix\s*\/>/g, "");
      if (/^ppt\/slides\//.test(name) && !/<p:bg\b/.test(xml)) {
        const layout = await related(name, "slideLayout");
        const master = layout ? await related(layout, "slideMaster") : null;
        if (master) {
          if (!backgroundColors.has(master)) {
            const theme = await related(master, "theme");
            backgroundColors.set(
              master,
              resolveMasterBackgroundColor(
                await zip.file(master)!.async("string"),
                theme ? await zip.file(theme)!.async("string") : "",
              ),
            );
          }
          const layoutXml = layout ? await zip.file(layout)!.async("string") : "";
          // A layout's own fill overrides its master; never replace it with the master color.
          const layoutHasFill = /<p:bg\b/.test(layoutXml);
          const theme = layoutHasFill ? await related(master, "theme") : null;
          const color = layoutHasFill
            ? resolveMasterBackgroundColor(layoutXml, theme ? await zip.file(theme)!.async("string") : "")
            : backgroundColors.get(master);
          xml = explicitSlideBackground(xml, color);
        }
      }
      zip.file(name, xml);
    }
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
