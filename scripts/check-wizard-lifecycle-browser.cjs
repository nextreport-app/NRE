// Synthetic browser checks only: no real sign-in, provider calls, paid generation or email.
// Supply Playwright via NODE_PATH when it is installed outside this repository.
const {createRequire}=require('node:module');const path=require('node:path');const fs=require('node:fs');const assert=require('node:assert/strict');
const root=process.cwd(),r=createRequire(path.join(root,'package.json')),chromium=r('playwright').chromium;
const output=process.env.NRE_BROWSER_OUTPUT||path.join(root,'storage/browser-checks/wizard-lifecycle');fs.mkdirSync(output,{recursive:true});
const fixture="import React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {useReportUploadWizard} from './src/components/report-upload-wizard/use-report-upload-wizard';\nimport {LoomVideoEmbed} from './src/components/loom-video-embed';\nimport {YouTubeVideoEmbed} from './src/components/youtube-video-embed';\nimport {ClientForm} from './src/components/client-form';\nimport {buildReportData} from './src/lib/nre/report-data';\n(window as any).previewData=buildReportData({accountName:'Audit',currencySymbol:'$',timezone:'America/New_York',monthlyBudget:null,mtdDailyRows:[],now:new Date(),reportType:'WEEKLY'});\nfunction Wizard(){const [context,setContext]=useState({id:'example',budget:500});(window as any).changeContext=setContext;const w=useReportUploadWizard({clientId:context.id,clientName:'Audit Client',clientMonthlyBudget:context.budget,clientTimezone:'America/New_York',currencySymbol:'$',clientCurrency:'USD',hasGoogleDriveConnected:false,initialLastDriveFolderId:null,initialLastDriveFolderName:null,initialPreviousMonthDataUpdatedAt:null,hasPreviousMonthData:false,clientTemplate:'DARK'});(window as any).w=w;return <output>{JSON.stringify({budget:w.clientMonthlyBudget,resuming:w.resumeBootstrapping,status:w.generateStatus,step:w.step})}</output>}\nfunction App(){const mode=new URLSearchParams(location.search).get('mode');return <main className=\"nre-app-shell\" style={{padding:16}}>{mode==='loom'?<LoomVideoEmbed loomId=\"fixture\" title=\"Audit video\" activateWhenHash=\"#video\"/>:mode==='youtube'?<YouTubeVideoEmbed videoId=\"fixture\" title=\"Audit video\" activateWhenHash=\"#video\"/>:mode==='logo'?<ClientForm initial={{accountName:'Audit',currency:'USD',timezone:'UTC'}}/>:<Wizard/>}</main>}\n(window as any).mount=()=>createRoot(document.getElementById('root')!).render(<App/>);\n";
(async()=>{
await r('esbuild').build({stdin:{contents:fixture,loader:'tsx',resolveDir:root},bundle:true,outfile:path.join(output,'fixture.js'),platform:'browser',jsx:'automatic',tsconfig:root+'/tsconfig.json',nodePaths:[root+'/node_modules'],define:{'process.env.NODE_ENV':'"production"','process.env':'{}'},plugins:[{name:'stubs',setup(b){
b.onResolve({filter:/\/toast$/},()=>({path:'toast',namespace:'stub'}));b.onResolve({filter:/site-theme-provider$/},()=>({path:'theme',namespace:'stub'}));b.onResolve({filter:/^next\/navigation$/},()=>({path:'nav',namespace:'stub'}));b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'stub'}));
b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:a.path==='toast'?'const value={showToast:(...args)=>window.toasts.push(args)};export const useToast=()=>value;':a.path==='theme'?'export const useSiteTheme=()=>({locale:"en"});':a.path==='nav'?'const router={replace:url=>{window.replaced=url},push:url=>{window.pushed=url},refresh(){}};const params=new URLSearchParams(location.search);export const useRouter=()=>router;export const useSearchParams=()=>params;':'import React from"react";export default function Link({children,...props}){return <a {...props}>{children}</a>}',loader:'tsx',resolveDir:root}));}}]});
const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});const results=[];try{for(const width of [320,1440])for(const mode of ['loom','youtube','logo','budget','resume','resume-comparison','resume-incomplete','resume-failure','csv']){
 const p=await b.newPage({viewport:{width,height:900}});p.setDefaultTimeout(10000);const errors=[];let reportReads=0,budgetReads=0,lateBudget,suggest=true;const previews=[];p.on('pageerror',e=>errors.push(e.message));await p.addInitScript(()=>{window.toasts=[]});
 await p.route('**/*',async r=>{const req=r.request(),url=new URL(req.url());if(url.origin!=='https://lifecycle.test')return r.fulfill({body:'',contentType:'text/html'});
 if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:'<html data-site-area="workspace" data-site-theme="light"><body class="nre-brand-theme" style="font-family:Arial"><div id="root"></div></body></html>'});
 if(url.pathname.endsWith('/design'))return r.fulfill({json:{client:{template:'DARK',agencyTemplateId:null},templates:[]}});
 if(url.pathname==='/api/clients/example/reports/fixture-report'){
  reportReads++;
  if(mode==='resume-failure')return r.abort();
  const common={ok:true,reportStatus:'COMPLETE',publishedAt:null,shareToken:'fixture-share'};
  if(mode==='resume-incomplete')return r.fulfill({json:{...common,share:null}});
  if(mode==='resume-comparison')return r.fulfill({json:{...common,share:null,
   resume:{platform:'META',reportType:'COMPARISON',cover:{dateRange:'June vs May'}}}});
  return r.fulfill({json:{...common,share:{platform:'META',reportType:'MONTHLY',cover:{dateRange:'June'}}}});
 }
 if(url.pathname==='/api/clients/example'){budgetReads++;if(budgetReads===1)return r.fulfill({json:{client:{monthlyBudget:900}}});lateBudget=r;return;}
 if(url.pathname==='/api/clients/other')return r.fulfill({json:{client:{monthlyBudget:700}}});
 if(url.pathname.endsWith('/reports/preview')){const form=await new Response(req.postDataBuffer(),{headers:{'content-type':req.headers()['content-type']}}).formData();previews.push(form.get('csvAlignResults'));return r.fulfill({json:{valid:true,data:await p.evaluate(()=>window.previewData),suggestCsvAlign:suggest,csvVerification:{status:'ok',checks:[],warnings:[]}}});}
 if(req.method()==='POST'&&url.pathname.endsWith('/reports'))throw Error('Must not generate reports');
 return r.fulfill({json:{ok:true,client:{monthlyBudget:null}}});});
 await p.goto('https://lifecycle.test/?mode='+mode+(['resume','resume-comparison','resume-incomplete','resume-failure'].includes(mode)?'&resumeReport=fixture-report':'')+(['loom','youtube'].includes(mode)&&width===1440?'#video':''));await p.addScriptTag({path:path.join(output,'fixture.js')});await p.evaluate(()=>window.mount());
 if(mode==='loom'||mode==='youtube'){if(width===320){assert.equal(await p.locator('iframe').count(),0);await p.evaluate(()=>{location.hash='#video'});}await p.getByTitle('Audit video',{exact:true}).waitFor();assert.equal(await p.locator('iframe').count(),1);}
 else if(mode==='logo'){await p.locator('summary').filter({hasText:'Branding, budget & notes'}).click();await p.getByLabel('Client logo — optional').setInputFiles({name:'audit.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>')});await p.getByAltText('Logo preview').waitFor();assert(await p.getByAltText('Logo preview').evaluate(e=>e.src.startsWith('blob:')));await p.waitForFunction(()=>{const img=document.querySelector('img[alt="Logo preview"]');return img?.complete&&img.naturalWidth>0});}
 else if(mode==='resume'||mode==='resume-comparison'){
  const comparison=mode==='resume-comparison';
  async function checkRestore(reads){
   await p.waitForFunction(()=>window.w?.generateStatus==='done'&&!window.w.resumeBootstrapping);
   const state=await p.evaluate(()=>{
    const {reportId,reportType,step,downloadUrl,shareToken,recoveredReport}=window.w;
    return {reportId,reportType,step,downloadUrl,shareToken,range:recoveredReport?.range};
   });
   assert.deepEqual(state,{reportId:'fixture-report',reportType:comparison?'COMPARISON':'MONTHLY',step:4,
    downloadUrl:'/api/reports/fixture-report/download',shareToken:'fixture-share',range:comparison?'June vs May':'June'});
   assert.equal(reportReads,reads);
  }
  await checkRestore(1);
  await p.evaluate(()=>window.w.setCampaignSearch('Unrelated state change'));
  await p.waitForTimeout(100);
  assert.equal(reportReads,1);
  // A link-only recovery must never persist default settings as the original import.
  // Each full reload therefore needs one fresh owner report read.
  await p.reload();
  await p.addScriptTag({path:path.join(output,'fixture.js')});
  await p.evaluate(()=>window.mount());
  await checkRestore(2);
 }
 else if(mode==='resume-failure'||mode==='resume-incomplete'){await p.waitForFunction(()=>window.replaced==='/clients/example/reports'&&!window.w.resumeBootstrapping);assert.equal(reportReads,1);assert((await p.evaluate(()=>window.toasts)).some(x=>x[0].includes('Could not restore')));}
 else if(mode==='budget'){await p.waitForFunction(()=>window.w?.clientMonthlyBudget===500);await p.evaluate(()=>dispatchEvent(new Event('focus')));await p.waitForFunction(()=>window.w.clientMonthlyBudget===900);await p.evaluate(()=>dispatchEvent(new Event('focus')));for(let i=0;i<100&&!lateBudget;i++)await p.waitForTimeout(50);assert(lateBudget);await p.evaluate(()=>window.changeContext({id:'other',budget:500}));await p.waitForFunction(()=>window.w.clientId==='other');await p.evaluate(()=>dispatchEvent(new Event('focus')));await p.waitForFunction(()=>window.w.clientMonthlyBudget===700);await lateBudget.fulfill({json:{client:{monthlyBudget:9999}}}).catch(()=>{});await p.waitForTimeout(50);assert.equal(await p.evaluate(()=>window.w.clientMonthlyBudget),700);await p.evaluate(()=>window.changeContext({id:'other',budget:750}));await p.waitForFunction(()=>window.w.clientMonthlyBudget===750);}
 else{await p.waitForFunction(()=>window.w?.reportType==='WEEKLY');await p.evaluate(()=>{window.w.setUploadSessionId('fixture-session');window.w.setStep(4)});await p.waitForFunction(()=>window.w.schedulingConfiguration().wizardOptions.csvAlignResults===true);for(let i=0;i<100&&!previews.includes('true');i++)await p.waitForTimeout(50);assert(previews.includes('true'));suggest=false;await p.evaluate(()=>window.w.setDateMode('prev7'));await p.waitForFunction(()=>window.w.dateMode==='prev7'&&window.w.schedulingConfiguration().wizardOptions.csvAlignResults===false);for(let i=0;i<100&&previews.at(-1)!=='false';i++)await p.waitForTimeout(50);assert.equal(previews.at(-1),'false');}
 assert.deepEqual(errors,[]);results.push({mode,width,passed:true});await p.close();
}}finally{await b.close();fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(results,null,2));}console.log(JSON.stringify(results,null,2));})().catch(e=>{console.error(e);process.exitCode=1});
