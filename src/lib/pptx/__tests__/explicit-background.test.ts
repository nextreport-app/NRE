import { expect, it } from "vitest";
import {
  explicitSlideBackground,
  resolveMasterBackgroundColor,
} from "../explicit-background";
import { preparePptxForGoogleSlides } from "../google-slides-compatibility";
import sharp from "sharp";
import fs from "node:fs";
import JSZip from "jszip";
it("resolves the actual master theme color and materializes it on the Drive conversion copy without changing image pixels", async () => {
  for (const file of ["dark.pptx", "meta-ads-light.pptx"]) {
    const original = fs.readFileSync(`templates/${file}`);
    const originalCopy = Buffer.from(original);
    const before = await JSZip.loadAsync(original);
    const zip = await JSZip.loadAsync(
      await preparePptxForGoogleSlides(original),
    );
    expect(original.equals(originalCopy)).toBe(true);
    const xml = await zip.file("ppt/slides/slide1.xml")!.async("string");
    expect(xml).toContain("<p:bg>");
    if (file === "dark.pptx")
      expect(xml).toContain('<a:srgbClr val="0D142F"/>');
    expect(xml).not.toContain("<a:alphaModFix/>");
    const image = "ppt/media/image17.png";
    expect(zip.file(image)).not.toBeNull();
    const beforePixels = await sharp(
      await before.file(image)!.async("nodebuffer"),
    )
      .raw()
      .toBuffer();
    const afterPixels = await sharp(await zip.file(image)!.async("nodebuffer"))
      .raw()
      .toBuffer();
    expect(afterPixels.equals(beforePixels)).toBe(true);
  }
}, 60000);
it("preserves custom backgrounds and leaves unknown/translucent backgrounds alone", () => {
  const slide = '<p:cSld name="test"><p:spTree/></p:cSld>';
  expect(explicitSlideBackground(slide, "0D142F")).toContain(
    '<p:cSld name="test"><p:bg>',
  );
  expect(explicitSlideBackground(slide, null)).toBe(slide);
  const own = "<p:cSld><p:bg><p:bgPr/></p:bg><p:spTree/></p:cSld>";
  expect(explicitSlideBackground(own, "FFFFFF")).toBe(own);
  expect(
    resolveMasterBackgroundColor(
      '<p:bg><a:solidFill><a:srgbClr val="ABCDEF"/><a:alpha val="50000"/></a:solidFill></p:bg>',
      "",
    ),
  ).toBeNull();
});
