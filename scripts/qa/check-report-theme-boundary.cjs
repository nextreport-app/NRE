/* eslint-disable @typescript-eslint/no-require-imports -- standalone browser QA */
// Uses built CSS only. No sign-in, customer data, network requests or application writes.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const cssDir = path.resolve('.next/static/css');
const css = fs.readdirSync(cssDir).filter(name => name.endsWith('.css')).map(name => fs.readFileSync(path.join(cssDir, name), 'utf8')).join('\n');
const report = '<main><div class="nre-client-report p-4"><p id="report-label" class="text-accent-orange">AD SPEND</p><span id="report-status" class="text-accent-orange bg-accent-orange/15">INACTIVE</span><h2 id="report-title" class="text-ink">Campaign performance</h2><p id="report-value" class="text-ink">264.82</p></div><p id="marketing-label" class="text-accent-orange">Marketing text</p></main>';
const buttons = '<div class="nre-brand-theme"><div class="nre-app-shell"><div class="nre-report-wizard"><div class="nre-report-share">'+['whatsapp','email','copy','slack','telegram','teams'].map(channel=>`<button class="nre-wizard-success-secondary nre-share-${channel}">${channel}</button>`).join('')+'</div></div></div></div>';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--no-sandbox']});
 try {
  const page=await browser.newPage();
  for(const theme of ['light','dark']) for(const width of [1440,390,320]) {
   await page.setViewportSize({width,height:800});
   await page.setContent(`<html data-site-area="marketing" data-site-theme="${theme}"><head><style>${css}</style></head><body>${report}</body></html>`);
   const colors=await page.evaluate(()=>Object.fromEntries(['report-label','report-status','report-title','report-value','marketing-label'].map(id=>[id,getComputedStyle(document.getElementById(id)).color])));
   assert.equal(colors['report-label'],'rgb(245, 180, 90)');
   assert.equal(colors['report-status'],'rgb(245, 180, 90)');
   assert.equal(colors['report-title'],'rgb(239, 240, 245)');
   assert.equal(colors['report-value'],'rgb(239, 240, 245)');
   if(theme==='light') assert.notEqual(colors['marketing-label'],colors['report-label']);
   await page.setContent(`<html data-site-area="workspace" data-site-theme="${theme}"><head><style>${css}</style></head><body>${buttons}</body></html>`);
   const styles=await page.locator('.nre-report-share button').evaluateAll(nodes=>nodes.map(node=>{const s=getComputedStyle(node);return {background:s.backgroundImage,color:s.color,border:s.borderColor};}));
   for(const style of styles) { assert.deepEqual(style,styles[0]); assert(style.background.includes('linear-gradient')); }
  }
  console.log('Report colors isolated from viewer theme; marketing colors preserved; all sharing buttons share one gradient style. Light/dark at 1440/390/320px passed.');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
