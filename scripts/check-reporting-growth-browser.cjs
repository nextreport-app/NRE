// Synthetic workflows only. Every request is intercepted; no providers, payments or emails.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const r = createRequire(path.join(process.cwd(), 'package.json'));
const { chromium } = r('playwright');
const output = process.env.NRE_BROWSER_OUTPUT || path.join(process.cwd(), 'storage/browser-checks/reporting-growth');
fs.mkdirSync(output, { recursive: true });
const fixture = `import React from 'react';import{createRoot}from'react-dom/client';
import{FirstReportGuide}from'./src/components/first-report-guide';import{RevenueDashboard}from'./src/components/revenue-dashboard';import{CompassWorkspace}from'./src/components/compass-workspace';
import{answerCompass}from'./src/lib/compass/model';import{context}from'./src/lib/compass/__tests__/fixture';import{crmCompassSource}from'./src/lib/compass/crm-evidence';import{buildRevenueReport}from'./src/lib/crm-sync/report';import{config,fields,record}from'./src/lib/crm-sync/__tests__/fixture';
const mode=new URLSearchParams(location.search).get('mode'),root=createRoot(document.getElementById('root'));const now=new Date('2026-11-20T12:00:00.000Z');
window.snapshot=buildRevenueReport([record],config,fields,{provider:'hubspot',version:1,currency:'USD',timezone:'UTC',accountId:'123'},now);
window.source={id:'source',provider:'hubspot',version:1,fields,config:null,error:null,lastSyncedAt:null,lastAttemptAt:null,syncing:false,snapshot:null,fresh:false,bindingChanged:false};
window.config=config;const c=context();c.sources.push(crmCompassSource({provider:'hubspot',version:1,configJson:JSON.stringify(config),snapshotJson:JSON.stringify(window.snapshot),lastError:null},{id:'client',currency:'USD',timezone:'UTC',metaAdAccountId:'123'},7,now));window.answers={overview:answerCompass(c,'overview'),business:answerCompass(c,'business')};
window.renderGuide=(state={})=>root.render(<main className="nre-app-shell p-4"><FirstReportGuide client={{id:'client',name:'Audit business',report:null,sentAt:null,repeatPlanned:false,...state}}/></main>);
window.mount=()=>mode==='guide'?window.renderGuide():root.render(<main className="nre-app-shell p-4">{mode==='revenue'?<RevenueDashboard clients={[{id:'client',accountName:'Audit business',currency:'USD',timezone:'UTC'},{id:'other',accountName:'Second business',currency:'INR',timezone:'Asia/Kolkata'}]} initialClientId="client"/>:<CompassWorkspace clients={[{id:'client',accountName:'Audit business'},{id:'other',accountName:'Second business'}]} initialClientId="client"/>}</main>);`;
(async () => {
  await r('esbuild').build({stdin:{contents:fixture,loader:'tsx',resolveDir:process.cwd()},bundle:true,outfile:path.join(output,'fixture.js'),platform:'browser',jsx:'automatic',tsconfig:path.join(process.cwd(),'tsconfig.json'),define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'navigation',setup(b){
    b.onResolve({filter:/^next\/(link|navigation)$/},args=>({path:args.path,namespace:'stub'}));
    b.onLoad({filter:/.*/,namespace:'stub'},args=>({contents:args.path==='next/link'?'import React from"react";export default function Link({children,...p}){return <a {...p}>{children}</a>}':'export const useRouter=()=>({refresh(){window.refreshed=true}});export const usePathname=()=>"/performance/revenue";',loader:'tsx',resolveDir:process.cwd()}));
  }}]});
  const cssDir=path.join(process.cwd(),'.next/static/css');
  const css=fs.readdirSync(cssDir).filter(f=>f.endsWith('.css')).map(f=>fs.readFileSync(path.join(cssDir,f),'utf8')).join('\n');
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const results=[];
  try { for (const width of [320,390,768,1440]) for (const theme of ['light','dark']) for (const mode of ['guide','revenue','compass']) {
    const page=await browser.newPage({viewport:{width,height:1000}});page.setDefaultTimeout(10000);
    await page.clock.setFixedTime(new Date('2026-11-20T12:00:00Z'));
    const errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      window.failRead=true;window.notices=[];
      const timeout=AbortSignal.timeout.bind(AbortSignal);AbortSignal.timeout=ms=>timeout(window.failRead?150:ms);
      const original=window.fetch;window.fetch=(url,init={})=>window.failRead&&String(url).endsWith('/crm')&&(!init.method||init.method==='GET')?new Promise((resolve,reject)=>{init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true});if(init.signal.aborted)reject(init.signal.reason)}):original(url,init);
    });
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!=='https://reporting-growth.test')return route.abort();
      if(!url.pathname.startsWith('/api/'))return route.fulfill({contentType:'text/html',body:`<html data-site-area="workspace" data-site-theme="${theme}"><body class="nre-brand-theme" style="font-family:Arial"><div id="root"></div></body></html>`});
      if(req.method()!=='GET')writes.push({path:url.pathname,body:req.postData()?req.postDataJSON():null});
      if(url.pathname.endsWith('/onboarding'))return writes.length===1?route.fulfill({status:503,json:{error:'Synthetic temporary failure'}}):route.fulfill({json:{ok:true}});
      if(url.pathname.endsWith('/schedule'))return route.fulfill({json:{settings:{enabled:false,time:'12:00',timezone:'UTC',days:7},recipient:'owner@example.test',nextDueAt:null,lastOutcome:null,delivery:null}});
      if(url.pathname==='/api/compass')return route.fulfill({json:await page.evaluate(topic=>window.answers[topic],/sales/.test(req.postDataJSON().question)?'business':'overview')});
      if(url.pathname.endsWith('/crm')){
        if(url.pathname.includes('/other/'))return route.fulfill({json:{source:null}});
        if(req.method()==='GET')return route.fulfill({json:{source:await page.evaluate(()=>window.connected?window.source:null)}});
        const body=req.postDataJSON();
        if(body.action==='connect')await page.evaluate(()=>{window.connected=true});
        if(body.action==='configure')await page.evaluate(config=>{window.source={...window.source,version:2,config}},body.config);
        if(body.action==='sync')await page.evaluate(()=>{window.source={...window.source,fresh:true,snapshot:{...window.snapshot,sourceVersion:2,checkedAt:new Date().toISOString()}}});
        return route.fulfill({json:{source:await page.evaluate(()=>window.source)}});
      }
      return route.fulfill({status:404,json:{error:'Unexpected fixture request'}});
    });
    await page.goto('https://reporting-growth.test/?mode='+mode);await page.addStyleTag({content:css});await page.addScriptTag({path:path.join(output,'fixture.js')});await page.evaluate(mode=>{window.failRead=mode==='revenue';window.mount()},mode);
    if(mode==='guide'){
      assert.equal(await page.getByRole('link',{name:'Review report →',exact:true}).count(),0);
      assert.equal(await page.getByRole('link',{name:'Automate future drafts →',exact:true}).count(),0);
      await page.evaluate(()=>window.renderGuide({report:{id:'report',emailsSent:0}}));
      assert((await page.getByRole('link',{name:'Review report →',exact:true}).getAttribute('href')).includes('/reports/report/view?back='));
      assert((await page.getByRole('link',{name:'Set next deadline →',exact:true}).getAttribute('href')).includes('setup=1'));
      await page.getByRole('button',{name:'Hide guide',exact:true}).click();await page.getByRole('alert').waitFor();
      assert(await page.getByRole('button',{name:'Hide guide',exact:true}).isEnabled());
      if(width===320)await page.screenshot({path:path.join(output,`${mode}-${theme}-${width}.png`),fullPage:true});
      await page.getByRole('button',{name:'Hide guide',exact:true}).click();await page.getByRole('region',{name:'Reporting setup',exact:true}).waitFor({state:'hidden'});assert(await page.evaluate(()=>window.refreshed));
    } else if(mode==='revenue'){
      await page.getByRole('alert').waitFor();assert(await page.getByRole('button',{name:'Reload CRM source',exact:true}).isEnabled());
      await page.evaluate(()=>{window.failRead=false});await page.getByRole('button',{name:'Reload CRM source',exact:true}).click();
      await page.getByRole('button',{name:'Connect and load field choices',exact:true}).waitFor();
      await page.getByLabel('CRM provider',{exact:true}).selectOption('ghl');await page.getByLabel('GHL location ID',{exact:true}).waitFor();
      await page.getByLabel('CRM provider',{exact:true}).selectOption('zoho');await page.getByLabel('Zoho data center',{exact:true}).waitFor();
      await page.getByLabel('CRM provider',{exact:true}).selectOption('hubspot');await page.getByLabel('CRM access token',{exact:true}).fill('audit-only-fake-token');
      await page.getByRole('button',{name:'Connect and load field choices',exact:true}).click();await page.getByLabel('Acquisition record unit',{exact:true}).waitFor();
      for(const[label,value]of [['Campaign/source ID property','campaign_id'],['Lifecycle stage property','stage'],['First-qualified milestone property','qualified_at'],['First-won milestone property','won_at'],['Won value property (optional)','won_value'],['Currency property (for won values)','currency']])await page.getByLabel(label,{exact:true}).selectOption(value);
      for(const[label,value]of [['New','other'],['Qualified','qualified'],['Won','won'],['__crm_no_stage','other']])await page.getByLabel('Stage '+label,{exact:true}).selectOption(value);
      await page.getByRole('checkbox',{name:/The value is recorded at first win/}).check();await page.getByLabel('Confirm CRM mapping',{exact:true}).check();
      await page.getByRole('button',{name:'Save CRM mapping',exact:true}).click();await page.getByRole('button',{name:'Sync CRM & campaign spend',exact:true}).click();
      await page.getByRole('heading',{name:'Campaign outcome report',exact:true}).waitFor();
      assert.deepEqual(writes.map(w=>w.body.action),['connect','configure','sync']);
      assert.equal(writes[1].body.config.autoSync,false);assert.equal(writes[1].body.config.mapping.stages.Won,'won');
      await page.getByLabel('Find revenue campaign').fill('missing-example');
      await page.getByText('No campaigns match these filters.',{exact:true}).waitFor();
      assert(await page.getByRole('button',{name:'Download outcome report CSV',exact:true}).isDisabled());
      await page.getByRole('button',{name:'Clear filters',exact:true}).click();
      assert(await page.getByRole('region',{name:'Campaign outcomes',exact:true}).isVisible() === (width >= 640));
      await page.getByLabel('Revenue attribution filter',{exact:true}).selectOption('unmatched');assert(await page.getByRole('button',{name:'Download outcome report CSV',exact:true}).isEnabled());
      const download=page.waitForEvent('download');await page.getByRole('button',{name:'Download outcome report CSV',exact:true}).click();
      const file=await download;const destination=path.join(output,`outcomes-${theme}-${width}.csv`);await file.saveAs(destination);assert(fs.readFileSync(destination,'utf8').includes('recorded_won_value'));
      assert.equal(await page.getByRole('link',{name:'Explain saved outcomes in Compass →',exact:true}).getAttribute('href'),'/compass?client=client');
      if(width===320)await page.screenshot({path:path.join(output,`${mode}-${theme}-${width}.png`),fullPage:true});
      await page.getByLabel('Revenue client',{exact:true}).selectOption('other');await page.getByRole('heading',{name:'Campaign outcome report',exact:true}).waitFor({state:'hidden'});
    } else {
      await page.getByRole('heading',{name:'Why it matters',exact:true}).count();
      await page.getByRole('button',{name:'Show recorded sales outcomes',exact:true}).click();
      try {await page.getByRole('heading',{name:'Recorded won value: $100.00',exact:true}).waitFor();}catch(error){await page.screenshot({path:path.join(output,`failure-${mode}-${theme}-${width}.png`),fullPage:true});fs.writeFileSync(path.join(output,`failure-${mode}-${theme}-${width}.txt`),await page.locator('body').innerText());throw error;}
      assert(await page.getByText('Why it matters',{exact:true}).count());assert(await page.getByRole('heading',{name:'Next actions',exact:true}).count());
      assert(!(await page.locator('.nre-compass-findings').last().innerText()).includes('%'));
      assert.equal(writes.filter(w=>w.path.endsWith('/schedule')).length,0);
      if(width===320)await page.screenshot({path:path.join(output,`${mode}-${theme}-${width}.png`),fullPage:true});
    }
    assert.deepEqual(errors,[]);assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth));
    results.push({mode,width,theme,passed:true});console.log('PASS',mode,width,theme);await page.close();
  }}finally{await browser.close();fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(results,null,2));}
  console.log(JSON.stringify({checks:results.length,results},null,2));
})().catch(error=>{console.error(error);process.exitCode=1});
