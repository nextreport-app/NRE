const theme=process.env.NRE_BROWSER_THEME === "light" ? "light" : "dark";
// Browser interaction check with synthetic provider responses. Requires Playwright and Chromium.
const {createRequire}=require('node:module');const r=createRequire(process.cwd()+'/package.json');const fs=require('node:fs');const path=require('node:path');const output=process.env.NRE_BROWSER_OUTPUT||path.join(process.cwd(),'storage/browser-checks/wizard');fs.mkdirSync(output,{recursive:true});
(async()=>{
const fixture=`import React from 'react';import{createRoot}from'react-dom/client';import{useReportUploadWizard}from'./src/components/report-upload-wizard/use-report-upload-wizard';import{WizardImportStep}from'./src/components/report-upload-wizard/steps/import-step';import{WizardCampaignsStep}from'./src/components/report-upload-wizard/steps/campaigns-step';import{WizardMetricsStep}from'./src/components/report-upload-wizard/steps/metrics-step';function App(){const w=useReportUploadWizard({clientId:'example',clientName:'Example',linkedMetaAdAccountId:'act_123',linkedMetaAdAccountName:'Example Ads',clientTimezone:'America/New_York',currencySymbol:'$',hasGoogleDriveConnected:false,initialLastDriveFolderId:null,initialLastDriveFolderName:null,initialPreviousMonthDataUpdatedAt:'2026-11-04T12:00:00Z',hasPreviousMonthData:true,clientTemplate:'DARK',metaConfigured:true,metaConnected:true,metaConnectedName:'Test User',apiSyncEnabled:true});window.w=w;return <><WizardImportStep/><WizardCampaignsStep/><WizardMetricsStep/><output id="step">{w.step}</output></>;}createRoot(document.getElementById('root')).render(<App/>);`;
const mocks=[[/next\/navigation$/,`const params=new URLSearchParams();const router={push:()=>{},replace:()=>{}};export const useRouter=()=>router;export const useSearchParams=()=>params;`],[/\/toast$/,`const toast={showToast:()=>{}};export const useToast=()=>toast;`],[/wizard-context$/,`export const useWizardContext=()=>window.w;`],[/site-theme-provider$/,`export const useSiteTheme=()=>({locale:'en'});`],[/wizard-step-help$/,`export const WizardStepHelp=()=>null;`]];
await r('esbuild').build({stdin:{contents:fixture,loader:'tsx',resolveDir:process.cwd()},bundle:true,define:{'process.env':'{}'},platform:'browser',jsx:'automatic',outfile:path.join(output,'browser.js'),plugins:[{name:'mock',setup(build){for(const[filter]of mocks)build.onResolve({filter},args=>({path:args.path,namespace:'mock'}));build.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:mocks.find(([filter])=>filter.test(args.path))[1],loader:'tsx'}));}}]});
const css=await r('postcss')([r('@tailwindcss/postcss')({base:process.cwd()})]).process(fs.readFileSync('src/app/globals.css','utf8'),{from:process.cwd()+'/src/app/globals.css'});const browser=await r('playwright').chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),args:['--no-sandbox']});
try{for(const width of [320,390,1440])for(const kind of ['WEEKLY','MONTHLY','COMPARISON','DAY_BREAKDOWN']){
 const page=await browser.newPage({viewport:{width,height:950}});page.setDefaultTimeout(10000);const errors=[];let sent;let analyzeCount=0;let syncFailuresRemaining=1;const syncs=[];page.on('pageerror',e=>{errors.push(e.message);console.log('PAGEERROR',e.stack)});
 await page.clock.install({time:new Date('2026-11-05T12:00:00Z')});
 await page.addInitScript(()=>{sessionStorage.setItem('nre.wizardDraft.example',JSON.stringify({version:1,savedAt:new Date().toISOString(),step:3,uploadSessionId:'expired-upload',platform:'META',reportType:'WEEKLY'}));if(!localStorage.getItem('nre.wizardPrefs.example'))localStorage.setItem('nre.wizardPrefs.example',JSON.stringify({dataSourceMode:'api',reportType:'WEEKLY',dateMode:'last7',includePreviousMonthComparison:true}));});
 await page.route('https://wizard.test/**',async route=>{const req=route.request(),url=new URL(req.url());
 if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:`<html lang="en" data-site-area="workspace" data-site-theme="${theme}"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css.css}</style><style>${fs.readFileSync('src/app/workspace-report-polish.css','utf8')}</style><style>body{background:var(--nre-dash-bg);padding:16px}#root{max-width:960px;margin:auto}</style></head><body class="nre-brand-theme"><div class="nre-app-shell"><main class="nre-report-wizard" id="root"></main></div><script>${fs.readFileSync(path.join(output,'browser.js'),'utf8').replaceAll('</script','<\\/script')}</script></body></html>`});
 if(url.pathname.endsWith('/design'))return route.fulfill({json:{client:{template:'DARK',agencyTemplateId:null},templates:[]}});
 if(url.pathname==='/api/meta/profiles')return route.fulfill({json:{profiles:[{id:'default',name:'Test User',connected:true,isDefault:true}],selectedId:'default'}});
 if(url.pathname==='/api/meta/adaccounts')return route.fulfill({json:{accounts:[{id:'act_123',accountId:'123',name:'Example Ads',currency:'USD',timezone:'America/Los_Angeles'},{id:'act_456',accountId:'456',name:'Another Agency Account',currency:'USD',timezone:'America/Los_Angeles'}]}});
 if(req.method()==='PATCH')return route.fulfill({json:{client:{timezone:JSON.parse(req.postData()).timezone}}});
 if(url.pathname.endsWith('/wizard-draft')){return route.fulfill({json:{draft:{version:1,savedAt:new Date().toISOString(),step:3,uploadSessionId:'expired-upload',platform:'META',reportType:'WEEKLY'}}});}
 if(url.pathname.endsWith('/selection')){return route.fulfill({json:{ok:true}});}
 if(url.pathname.endsWith('/sync-api')){sent=req.postDataJSON();syncs.push(sent);if(syncFailuresRemaining>0){syncFailuresRemaining--;return route.fulfill({status:503,json:{error:'Meta is temporarily unavailable.'}});}return route.fulfill({json:{ok:true,csvText:'Campaign name,Day,Amount spent (USD)\nTest leads,2026-11-04,100',rowCount:1,metaSyncDiagnostics:{mappedResultsSum:157,rowCount:81,sampleActionTypes:['offsite_conversion.fb_pixel_schedule']},hasPreviousMonthData:false,metaAdAccountId:'act_123'}});}
 if(url.pathname.endsWith('/analyze')){analyzeCount++;return route.fulfill({json:{valid:true,uploadSessionId:'fixture-session',campaigns:['Test leads','Small spend','Zero spend'],selectedCampaigns:['Test leads','Small spend'],campaignSpend:{'Test leads':100,'Small spend':4,'Zero spend':0},zeroSpendCampaigns:['Zero spend'],selectedAdSets:[],newAdSetKeys:analyzeCount>1?['Test leads\0New audience']:[],adSetGroups:[{campaignName:'Test leads',adSetNames:analyzeCount>1?['Audience A','Audience B','New audience']:['Audience A','Audience B']},{campaignName:'Small spend',adSetNames:['Only audience']},{campaignName:'Zero spend',adSetNames:['Previously active A','Previously active B']}],lowSpendCampaigns:[],headers:['Campaign name','Day','Amount spent (USD)'],dateBounds:{minIso:'2026-08-07',maxIso:'2026-11-04'},weeklyOptions:{last7:{startIso:'2026-10-29',endIso:'2026-11-04'},prev7:{startIso:'2026-10-22',endIso:'2026-10-28'},last14:{startIso:'2026-10-22',endIso:'2026-11-04'}},dateSelection:{mode:'custom',customStart:'2026-08-07',customEnd:'2026-11-04'}}});}
 if(url.pathname.endsWith('/upload-session-context')){const request=req.postDataJSON();const recent=request.dateSelection?.mode==='last7';return route.fulfill({json:{ok:true,campaigns:['Test leads','Small spend','Zero spend'],campaignSpend:{'Test leads':recent?200:100,'Small spend':recent?5:4,'Zero spend':0},selectedCampaigns:['Test leads','Small spend'],zeroSpendCampaigns:['Zero spend'],campaignSpendLabel:'Reporting-period spend',headers:['Campaign name','Day','Amount spent (USD)'],adSetGroups:[]}});}
 if(url.pathname.endsWith('/reports'))throw Error('Browser check must never generate a report');
 if(url.pathname.endsWith('/metrics')){
 const metrics=[{key:'spend',label:'Amount spent',format:'currency',csvName:'Amount spent'},{key:'impressions',label:'Impressions',format:'number',csvName:'Impressions'},{key:'results',label:'Leads',format:'number',csvName:'Results'},{key:'cpr',label:'Cost per lead',format:'currency',csvName:'Cost per result'}];
 return route.fulfill({json:{campaignObjectives:Object.fromEntries(['test leads','small spend'].map(name=>[name,{resultLabel:'LEADS',costLabel:'Cost per lead',confidence:'cached',requiresConfirmation:false}])),perCampaignSelection:Object.fromEntries(['test leads','small spend'].map(name=>[name,metrics])),perCampaignAvailable:{}}});
 }
 return route.fulfill({json:{client:{monthlyBudget:null},ok:true}});
 });

 await page.goto('https://wizard.test/');
 await page.locator(`[data-report-kind="${kind}"]`).click();
 await page.waitForFunction(type=>window.w.reportType===type,kind);
 const sync=page.getByRole('button',{name:'Sync & analyze',exact:true});
 await sync.waitFor();await sync.click();
 await page.getByText('Meta is temporarily unavailable.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Retry',exact:true}).click();
 await page.waitForFunction(()=>window.w.step===2);
 await page.getByLabel('Test leads',{exact:true}).waitFor();
 if(!(await page.getByLabel('Small spend',{exact:true}).isChecked()))throw Error('positive spend campaign not selected');
 if(await page.evaluate(()=>window.w.selectedAdSets.size!==0))throw Error('unexpected optional ad sets');
 const lead=page.getByLabel('Test leads',{exact:true});await lead.uncheck();await lead.check();
 await page.getByRole('button',{name:'Continue to metrics',exact:true}).click();
 await page.waitForFunction(()=>window.w.step===3);
 await page.screenshot({path:path.join(output,`metrics-${kind}-${width}.png`),fullPage:true});
 await page.getByRole('button',{name:'Continue to generate',exact:true}).click();
 await page.waitForFunction(()=>window.w.step===4);
 if(syncs.length!==2||analyzeCount!==1)throw Error('sync retry must analyze only its successful response');
 if(sent.reportType!==kind)throw Error('wrong synced report type');
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('workflow overflow');
 if(errors.length)throw Error('Unexpected browser errors: '+JSON.stringify(errors));
 await page.screenshot({path:path.join(output,`ready-${kind}-${width}.png`),fullPage:true});
 console.log('PASS '+width+' '+kind+': sync failure/retry, analysis, campaigns, objectives and metrics; no generation');
 await page.close();
}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
