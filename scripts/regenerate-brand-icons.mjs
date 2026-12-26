/** Regenerate the Balanced web, email, social and browser artwork and the neutral report icon. */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, join, dirname } from "node:path";
import sharp from "sharp";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = path => readFileSync(join(root, path), "utf8");
const write = (path, data) => writeFileSync(join(root, path), data);
const wordmark = read("public/brand/nextreport-wordmark.svg");
const icon = read("public/brand/nextreport-icon.svg");
// The browser drawing has wider gaps than the large symbol. Keep it as a master.
const favicon = read("public/favicon.svg");
const viewBox = wordmark.match(/viewBox="([^"]+)"/)[1];
const [, , width, height] = viewBox.split(" ").map(Number);
const inner = wordmark.slice(wordmark.indexOf(">") + 1, wordmark.lastIndexOf("</svg>"));
write("src/lib/brand-artwork.json", JSON.stringify({ width, height, viewBox, svg: inner }, null, 2) + "\n");

const png = (svg, size) => {
  const sourceWidth = Number(svg.match(/width="([\d.]+)"/)[1]);
  const density = Math.max(72, Math.ceil(72 * size * 2 / sourceWidth));
  return sharp(Buffer.from(svg), { density }).resize({ width: size }).png({ compressionLevel: 9 }).toBuffer();
};
const inverse = wordmark.replaceAll("#000000", "#FFFFFF");
write("public/brand/nextreport-wordmark-inverse.svg", inverse);
write("public/brand/nextreport-wordmark.png", await png(wordmark, 1200));
write("public/brand/nextreport-wordmark-inverse.png", await png(inverse, 1200));
write("public/logo.svg", wordmark);
write("public/logo.png", await png(wordmark, 2460));

const frames = [];
const aliases = new Map([[32, "favicon-32.png"], [48, "favicon.png"], [1048, "favicon-large.png"]]);
for (const size of [16, 32, 48, 180, 512, 1048]) {
  const source = size === 16 ? favicon : icon;
  // Oversample tab artwork so small transparent separators survive rasterisation.
  const density = size <= 48 ? 1440 : 144;
  const sized = source.replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);
  const buf = await sharp(Buffer.from(sized), { density }).resize(size).png({ compressionLevel: 9 }).toBuffer();
  write(`public/brand/nextreport-icon-${size}.png`, buf);
  if (aliases.has(size)) write(`public/${aliases.get(size)}`, buf);
  if (size <= 48) frames.push({ size, buf });
}

const header = Buffer.alloc(6);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(frames.length, 4);
let offset = header.length + frames.length * 16;
const entries = frames.map(({ size, buf }) => {
  const entry = Buffer.alloc(16);
  entry[0] = entry[1] = size;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(buf.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += buf.length;
  return entry;
});
const ico = Buffer.concat([header, ...entries, ...frames.map(frame => frame.buf)]);
// A file in src/app would force this favicon onto white-label shares too.
write("public/favicon.ico", ico);
write("public/report-icons/document.png", await png(read("public/report-icons/document.svg"), 512));
console.log("Regenerated NextReport Balanced artwork and 16/32/48 px favicons.");
