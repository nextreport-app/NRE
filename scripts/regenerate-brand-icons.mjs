/**
 * Regenerates option B SVG/PNG wordmarks, the N icon and all favicon copies.
 * Wordmark outlines are stored in src/lib/brand-artwork.json (Inter 800, OFL).
 * Run: node scripts/regenerate-brand-icons.mjs
 */
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const artwork = JSON.parse(readFileSync(join(root, "src/lib/brand-artwork.json"), "utf8"));
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="NextReport"><rect width="64" height="64" rx="15" fill="#1769d2"/><path d="M16 49V15h8l16 21V15h8v34h-8L24 28v21Z" fill="#fff"/></svg>`;
function wordmark(ink) {
  const t = artwork.accentTail;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${artwork.width} ${artwork.height}" role="img" aria-label="NextReport"><path fill="${ink}" d="${artwork.inkPath}"/><path fill="#1769d2" d="${artwork.accentPath}"/><svg x="${t.x}" y="${t.y}" width="${t.width}" height="${t.height}" viewBox="${t.x} ${t.y} ${t.width} ${t.height}" overflow="hidden"><path fill="${ink}" d="${artwork.accentPath}"/></svg></svg>`;
}
for (const name of ["logo.svg", "favicon.svg", "brand/nextreport-icon.svg"]) writeFileSync(join(root, "public", name), icon);
for (const [suffix, ink] of [["", "#101114"], ["-inverse", "#ffffff"]]) {
  const svg = wordmark(ink);
  writeFileSync(join(root, `public/brand/nextreport-wordmark${suffix}.svg`), svg);
  writeFileSync(join(root, `public/brand/nextreport-wordmark${suffix}.png`), await sharp(Buffer.from(svg), { density: 300 }).resize({ width: 1200 }).png().toBuffer());
}
const logoSvg = Buffer.from(icon);
const faviconSvg = logoSvg;

async function pngFromSvg(svg, size) {
  return sharp(svg, { density: Math.max(192, size * 4) })
    .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

function encodeIco(images) {
  const count = images.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  let offset = 6 + count * 16;
  const parts = [header];
  for (const { width, height, buf } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(width >= 256 ? 0 : width, 0);
    entry.writeUInt8(height >= 256 ? 0 : height, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    parts.push(entry);
    offset += buf.length;
  }
  return Buffer.concat([...parts, ...images.map(image => image.buf)]);
}

writeFileSync(join(root, "public/logo.png"), await pngFromSvg(logoSvg, 512));

const fav16 = await pngFromSvg(faviconSvg, 16);
const fav32 = await pngFromSvg(faviconSvg, 32);
const fav48 = await pngFromSvg(faviconSvg, 48);
writeFileSync(join(root, "public/favicon-32.png"), fav32);
writeFileSync(join(root, "public/favicon.png"), fav48);
writeFileSync(join(root, "public/favicon-large.png"), await pngFromSvg(faviconSvg, 180));
const ico = encodeIco([
    { width: 16, height: 16, buf: fav16 },
    { width: 32, height: 32, buf: fav32 },
    { width: 48, height: 48, buf: fav48 },
  ]);
writeFileSync(join(root, "public/favicon.ico"), ico);
writeFileSync(join(root, "src/app/favicon.ico"), ico);
writeFileSync(join(root, "public/brand/nextreport-icon-16.png"), fav16);
writeFileSync(join(root, "public/brand/nextreport-icon-32.png"), fav32);
writeFileSync(join(root, "public/brand/nextreport-icon-512.png"), await pngFromSvg(logoSvg, 512));
writeFileSync(join(root, "public/brand/nextreport-icon-180.png"), await pngFromSvg(faviconSvg, 180));

console.log("Regenerated NextReport wordmarks, N icon and favicon assets");
