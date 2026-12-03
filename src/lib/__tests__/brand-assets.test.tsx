import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import { renderToStaticMarkup } from "react-dom/server";
import { BrandWordmark } from "@/components/brand-wordmark";
import { emailBrandWordmark } from "@/lib/brand-email";

const asset = (name: string) => readFileSync(resolve("public", name));
describe("NextReport cut-paper artwork", () => {
  it("renders accessible, font-independent wordmarks with the matching cut-paper icon", () => {
    const html = renderToStaticMarkup(<BrandWordmark />);
    expect(html).toContain('aria-label="NextReport"');
    expect(html).toContain('role="img"');
    expect(html).toContain('<linearGradient');
    expect(html).toContain('stop-color="#17b4ff"');
    expect(html).toContain('fill="#fff"');
    expect(html).toContain('viewBox="0 0 64 64"');
    expect(html).not.toMatch(/<text|<image|<img/);
    expect(renderToStaticMarkup(<BrandWordmark inverse />)).toMatch(/<g[^>]+fill="#ffffff"/);
  });
  it("keeps raster wordmarks transparent and at the same wide aspect ratio", async () => {
    for (const suffix of ["", "-inverse"]) {
      const image = await sharp(asset(`brand/nextreport-wordmark${suffix}.png`)).metadata();
      expect(image.hasAlpha).toBe(true);
      expect(image.width! / image.height!).toBeGreaterThan(5);
      expect(image.width).toBe(1200);
    }
  });
  it("keeps the chosen upright proportions and white slots at favicon sizes", async () => {
    for (const size of [16, 32, 180, 512]) {
      const { data, info } = await sharp(asset(`brand/nextreport-icon-${size}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const pixels = Array.from({ length: info.width * info.height }, (_, i) => i * 4);
      const blue = pixels.filter(i => data[i + 3] > 128);
      const xs = blue.map(i => (i / 4) % info.width), ys = blue.map(i => Math.floor(i / 4 / info.width));
      const ratio = (xs.reduce((a,b) => Math.max(a,b), -Infinity) - xs.reduce((a,b) => Math.min(a,b), Infinity) + 1) / (ys.reduce((a,b) => Math.max(a,b), -Infinity) - ys.reduce((a,b) => Math.min(a,b), Infinity) + 1);
      expect(ratio).toBeGreaterThan(.75);
      expect(ratio).toBeLessThan(.9);
      expect(pixels.some(i => data[i] > 245 && data[i + 1] > 245 && data[i + 2] > 245 && data[i + 3] > 240)).toBe(true);
    }
  });
  it("serves matching favicon routes with valid 16/32/48px ICO images", async () => {
    const ico = asset("favicon.ico");
    expect(readFileSync(resolve("src/app/favicon.ico"))).toEqual(ico);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(3);
    for (let index = 0; index < 3; index++) {
      const entry = 6 + index * 16;
      const size = [16, 32, 48][index];
      const length = ico.readUInt32LE(entry + 8);
      const offset = ico.readUInt32LE(entry + 12);
      expect(offset).toBeGreaterThanOrEqual(54);
      expect(offset + length).toBeLessThanOrEqual(ico.length);
      const image = await sharp(ico.subarray(offset, offset + length)).metadata();
      expect(image.width).toBe(size);
      expect(image.height).toBe(size);
    }
    expect(asset("favicon.svg")).toEqual(asset("brand/nextreport-icon.svg"));
    expect(asset("favicon-32.png")).toEqual(asset("brand/nextreport-icon-32.png"));
  });
  it("uses real PNG wordmarks with alternate text in both email header palettes", () => {
    expect(emailBrandWordmark("https://app.test/base")).toContain('src="https://app.test/brand/nextreport-wordmark.png"');
    expect(emailBrandWordmark(undefined, true)).toContain("nextreport-wordmark-inverse.png");
    expect(emailBrandWordmark()).toContain('alt="NextReport"');
  });
});
