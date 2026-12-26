import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import { renderToStaticMarkup } from "react-dom/server";
import { BrandWordmark } from "@/components/brand-wordmark";
import { ROOT_METADATA } from "@/lib/seo";
import artwork from "@/lib/brand-artwork.json";
import { emailBrandWordmark } from "@/lib/brand-email";

const asset = (name: string) => readFileSync(resolve("public", name));
describe("NextReport Balanced artwork", () => {
  it("renders accessible, font-independent wordmarks with the matching blue-and-orange donut", () => {
    const html = renderToStaticMarkup(<BrandWordmark />);
    expect(html).toContain('aria-label="NextReport"');
    expect(html).toContain('role="img"');
    expect(html).toContain('fill="#1769D2"');
    expect(html).toContain('fill="#000000"');
    expect(html).not.toMatch(/<text|<image|<img|linearGradient/);
    const inverse = renderToStaticMarkup(<BrandWordmark inverse />);
    expect(inverse).toContain("nre-brand-wordmark-inverse");
    expect(inverse).toContain('fill="#000000"');
  });
  it("keeps the inline and public wordmarks in sync with both Balanced variants", () => {
    const master = asset("brand/nextreport-wordmark.svg").toString();
    expect(asset("logo.svg").toString()).toBe(master);
    expect(master).toContain('viewBox="' + artwork.viewBox + '"');
    expect(master).toContain(artwork.svg);
    expect(artwork.svg.match(/stroke-width="3.4"/g)).toHaveLength(9);
    expect(artwork.svg.match(/fill="#EB5638"/g)).toHaveLength(1);
    expect(artwork.svg.match(/fill="#1769D2"/g)).toHaveLength(2);
    expect(asset("brand/nextreport-wordmark-inverse.svg").toString())
      .toBe(master.replaceAll("#000000", "#FFFFFF"));
  });

  it("keeps email wordmarks at the approved wide aspect ratio", async () => {
    for (const suffix of ["", "-inverse"]) {
      const image = await sharp(asset(`brand/nextreport-wordmark${suffix}.png`)).metadata();
      expect(image.hasAlpha).toBe(true);
      const { data } = await sharp(asset(`brand/nextreport-wordmark${suffix}.png`))
        .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      // Sample inside the vertical stem of the N and outside the transparent mark.
      const stem = (100 * image.width! + 40) * 4;
      expect(data[3]).toBe(0);
      expect([...data.subarray(stem, stem + 4)]).toEqual(suffix ? [255, 255, 255, 255] : [0, 0, 0, 255]);
      expect(image.width! / image.height!).toBeGreaterThan(5);
      expect(image.width).toBe(1200);
    }
  });
  it("keeps the circular donut and transparent center at favicon sizes", async () => {
    for (const size of [16, 32, 180, 512]) {
      const { data, info } = await sharp(asset(`brand/nextreport-icon-${size}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const pixels = Array.from({ length: info.width * info.height }, (_, i) => i * 4);
      const blue = pixels.filter(i => data[i + 3] > 128);
      const xs = blue.map(i => (i / 4) % info.width), ys = blue.map(i => Math.floor(i / 4 / info.width));
      const ratio = (xs.reduce((a,b) => Math.max(a,b), -Infinity) - xs.reduce((a,b) => Math.min(a,b), Infinity) + 1) / (ys.reduce((a,b) => Math.max(a,b), -Infinity) - ys.reduce((a,b) => Math.min(a,b), Infinity) + 1);
      expect(ratio).toBeGreaterThan(.95);
      expect(ratio).toBeLessThan(1.05);
      expect(data[(Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4 + 3]).toBe(0);
      expect(pixels.some(i => data[i] > 200 && data[i + 1] < 130 && data[i + 3] > 128)).toBe(true);
    }
  });
  it("serves matching favicon routes with valid 16/32/48px ICO images", async () => {
    const ico = asset("favicon.ico");
    // A framework favicon is injected even when a white-label route sets its own icons.
    expect(existsSync(resolve("src/app/favicon.ico"))).toBe(false);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(3);
    for (let index = 0; index < 3; index++) {
      const entry = 6 + index * 16;
      const size = [16, 32, 48][index];
      const length = ico.readUInt32LE(entry + 8);
      const offset = ico.readUInt32LE(entry + 12);
      expect(offset).toBeGreaterThanOrEqual(54);
      expect(offset + length).toBeLessThanOrEqual(ico.length);
      const frame = ico.subarray(offset, offset + length);
      expect(frame).toEqual(asset(`brand/nextreport-icon-${size}.png`));
      const image = await sharp(frame).metadata();
      expect(image.width).toBe(size);
      expect(image.height).toBe(size);
    }
    expect(asset("favicon.png")).toEqual(asset("brand/nextreport-icon-48.png"));
    expect(asset("favicon-32.png")).toEqual(asset("brand/nextreport-icon-32.png"));
  });
  it("keeps the wider tab separators and advertises the new icon URLs", async () => {
    for (const name of ["favicon.svg", "brand/nextreport-icon-16.png"]) {
      const { data, info } = await sharp(asset(name)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect([info.width, info.height]).toEqual([16, 16]);
      const alpha = (x: number, y: number) => data[(y * 16 + x) * 4 + 3];
      // The top gap spans two partial pixels. Both are over 50% transparent.
      expect(alpha(7, 2)).toBeLessThan(128);
      expect(alpha(8, 2)).toBeLessThan(128);
      expect(alpha(6, 2)).toBeGreaterThan(220);
      expect(alpha(9, 2)).toBeGreaterThan(220);
    }
    const icons = JSON.stringify(ROOT_METADATA.icons);
    for (const path of ["favicon.svg", "favicon.ico", "brand/nextreport-icon-16.png", "brand/nextreport-icon-32.png", "brand/nextreport-icon-180.png"]) {
      expect(icons).toContain(`/${path}?v=balanced-v3`);
    }
  });

  it("uses real PNG wordmarks with alternate text in both email header palettes", () => {
    expect(emailBrandWordmark("https://app.test/base")).toContain('src="https://app.test/brand/nextreport-wordmark.png?v=balanced-v3"');
    expect(emailBrandWordmark(undefined, true)).toContain("nextreport-wordmark-inverse.png?v=balanced-v3");
    expect(emailBrandWordmark()).toContain('alt="NextReport"');
  });
});
