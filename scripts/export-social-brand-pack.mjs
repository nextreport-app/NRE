/** Export approved vector artwork to upload canvases; no platform account access. */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const out=resolve(process.argv[2] || join(root,'../exports/nextreport-refined/social-upload-pack'));
mkdirSync(out,{recursive:true});
const icon=readFileSync(join(root,'public/brand/nextreport-icon.svg'));
const wordmark=readFileSync(join(root,'public/brand/nextreport-wordmark.svg'));
const profiles=[['facebook',1080],['instagram',1080],['x',400],['linkedin-company',300],['linkedin-personal',400],['reddit',256],['google-business',720]];
const covers=[
  {name:'facebook',w:1640,h:720,logoW:1100,x:270,y:220,urlY:470,font:40},
  {name:'x',w:1500,h:500,logoW:900,x:450,y:145,urlY:365,font:34},
  {name:'linkedin-company',w:1128,h:191,logoW:650,x:365,y:22,urlY:164,font:19},
  {name:'linkedin-personal',w:1584,h:396,logoW:960,x:470,y:85,urlY:320,font:32},
  {name:'reddit-profile',w:1200,h:400,logoW:800,x:300,y:98,urlY:300,font:32},
  {name:'reddit-community',w:1920,h:384,logoW:1050,x:435,y:65,urlY:310,font:35},
  {name:'google-business',w:1024,h:576,logoW:840,x:92,y:175,urlY:390,font:34},
];
for(const[name,size]of profiles){
  const iconSize=Math.round(size*.9),left=Math.floor((size-iconSize)/2);
  const mark=await sharp(icon).resize(iconSize,iconSize).png().toBuffer();
  await sharp({create:{width:size,height:size,channels:4,background:'#ffffff'}}).composite([{input:mark,left,top:left}]).png().toFile(join(out,`${name}-profile-${size}x${size}.png`));
}
for(const c of covers){
  const logo=await sharp(wordmark,{density:192}).resize({width:c.logoW}).png().toBuffer();
  const url=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${c.w}" height="${c.h}"><text x="${c.x+c.logoW/2}" y="${c.urlY}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${c.font}" fill="#000000">nextreport.net</text></svg>`);
  await sharp({create:{width:c.w,height:c.h,channels:4,background:'#ffffff'}}).composite([{input:logo,left:c.x,top:c.y},{input:url}]).png().toFile(join(out,`${c.name}-cover-${c.w}x${c.h}.png`));
}
await sharp(wordmark,{density:192}).resize({width:2000,height:1500,fit:'contain',background:{r:0,g:0,b:0,alpha:0}}).png().toFile(join(out,'nextreport-wordmark-2000x1500.png'));
copyFileSync(join(root,'public/brand/nextreport-icon-1048.png'),join(out,'nextreport-favicon-1048x1048.png'));
copyFileSync(join(root,'public/brand/nextreport-wordmark.svg'),join(out,'nextreport-wordmark.svg'));
copyFileSync(join(root,'public/brand/nextreport-icon.svg'),join(out,'nextreport-favicon.svg'));
const readme=`NextReport social upload pack\n\nApproved three-segment donut, original black lettering and original blue/orange.\nProfile images use the icon on white; covers use the wordmark and nextreport.net.\nThe transparent master wordmark is centred without stretching on its 2000x1500 canvas.\n\nRecommended upload canvases (pixels):\n${profiles.map(([n,s])=>`${n}: profile ${s}x${s}`).join('\n')}\n${covers.map(c=>`${c.name}: cover ${c.w}x${c.h}`).join('\n')}\n\nInstagram has no separate profile cover.\nLinkedIn company and personal covers are different: use the matching file.\nReddit profile and community (subreddit) covers are separate formats.\nThese are recommended design/export canvases, not a claim of mandatory current platform limits.\nPlatforms crop differently by device and may overlay profile photos. Check the upload preview.\nGoogle may choose a different photo to display as your business cover.\nNo public profile was changed or uploaded by this export.\n`;
writeFileSync(join(out,'READ-ME.txt'),readme);
console.log(`Exported ${profiles.length} profile images, ${covers.length} covers and four master assets.`);
