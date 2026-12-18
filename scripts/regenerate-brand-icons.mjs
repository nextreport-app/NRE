/** Rasterize the approved SVG wordmark and donut without changing their colors. */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, join, dirname } from "node:path";
import sharp from "sharp";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const wordmark = readFileSync(join(root, "public/brand/nextreport-wordmark.svg"), "utf8");
const icon = readFileSync(join(root, "public/brand/nextreport-icon.svg"), "utf8");
const inner = wordmark.slice(wordmark.indexOf(">") + 1, wordmark.lastIndexOf("</svg>"));
writeFileSync(join(root, "src/lib/brand-artwork.json"), JSON.stringify({width:2460,height:450,viewBox:"140 650 1230 225",svg:inner}, null, 2) + "\n");
const backed = wordmark.replace(/(<svg[^>]*>)/, '$1<rect x="140" y="650" width="1230" height="225" rx="10" fill="#ffffff"/>');
const png = (svg, width) => sharp(Buffer.from(svg), {density:144}).resize({width}).png().toBuffer();
for (const [suffix,svg] of [["",wordmark],["-inverse",backed]]) {
  writeFileSync(join(root, `public/brand/nextreport-wordmark${suffix}.svg`),svg);
  writeFileSync(join(root, `public/brand/nextreport-wordmark${suffix}.png`),await png(svg,1200));
}
writeFileSync(join(root,"public/logo.svg"),wordmark);
writeFileSync(join(root,"public/logo.png"),await png(wordmark,2460));
writeFileSync(join(root,"public/favicon.svg"),icon);
for (const size of [16,32,48,180,512,1048]) writeFileSync(join(root,`public/brand/nextreport-icon-${size}.png`),await png(icon,size));
for (const [name,size] of [["favicon-32.png",32],["favicon.png",48],["favicon-large.png",1048]]) writeFileSync(join(root,`public/${name}`),await png(icon,size));
const images=await Promise.all([16,32,48].map(async size=>({size,buf:await png(icon,size)})));
const header=Buffer.alloc(6);header.writeUInt16LE(1,2);header.writeUInt16LE(images.length,4);
let offset=6+images.length*16;
const entries=images.map(({size,buf})=>{const e=Buffer.alloc(16);e[0]=size;e[1]=size;e.writeUInt16LE(1,4);e.writeUInt16LE(32,6);e.writeUInt32LE(buf.length,8);e.writeUInt32LE(offset,12);offset+=buf.length;return e;});
const ico=Buffer.concat([header,...entries,...images.map(i=>i.buf)]);
for(const name of ["public/favicon.ico","src/app/favicon.ico"])writeFileSync(join(root,name),ico);
console.log("Regenerated approved donut identity; original black, blue and orange retained.");
