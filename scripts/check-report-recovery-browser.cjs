// Controlled browser failures only. No login, provider requests, generation, payments or emails.
const {createRequire}=require('node:module'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.cwd(),r=createRequire(path.join(root,'package.json')),{chromium}=r('playwright');
const out=process.env.NRE_BROWSER_OUTPUT||path.join(root,'storage/browser-checks/report-recovery');fs.mkdirSync(out,{recursive:true});
const fixture=`import React from 'react';import{createRoot}from'react-dom/client';
import{ReportShareReview}from'./src/components/report-share-review';import{ReportSendPanel}from'./src/components/report-send-panel';import{ClientDeliveryProfileEditor}from'./src/components/client-delivery-profile-editor';import{ReportInbox}from'./src/components/report-inbox';import{ReportDraftDrive}from'./src/components/report-draft-drive';import{ReportManagementActions}from'./src/components/report-management-actions';import{ReportingAutomationLink}from'./src/components/reporting-automation-link';import{buildReportData}from'./src/lib/nre/report-data';import{buildShareReportData}from'./src/lib/nre/share-report';
window.share=buildShareReportData(buildReportData({accountName:'Audit business',currencySymbol:'$',timezone:'UTC',monthlyBudget:null,mtdDailyRows:[],now:new Date('2026-07-20T12:00Z'),reportType:'WEEKLY'}),new Map(),new Date('2026-07-20T12:00Z'),{currencySymbol:'$'});
const mode=new URLSearchParams(location.search).get('mode');window.mount=()=>createRoot(document.getElementById('root')).render(<main className="nre-app-shell" style={{padding:16,minWidth:0}}>{(mode==='editor'||mode==='draft-editor')?<ReportShareReview clientId="audit-client" reportId="audit-report" shareToken={mode==='draft-editor'?null:'audit'} syncPowerPointOnPublish={mode==='draft-editor'}/>:mode==='send'?<ReportSendPanel reportId="audit-report"/>:mode==='defaults'?<ClientDeliveryProfileEditor clientId="audit-client"/>:(mode==='inbox'||mode==='approval')?<ReportInbox/>:mode==='drive'?<ReportDraftDrive reportId="audit-report" onSaved={async()=>{window.saved=true}}/>:mode==='manage'?<ReportManagementActions clientId="audit-client" reportId="audit-report"/>:<ReportingAutomationLink clientId="audit-client"/>}</main>);`;
(async()=>{
await r('esbuild').build({stdin:{contents:fixture,loader:'tsx',resolveDir:root},bundle:true,outfile:path.join(out,'fixture.js'),platform:'browser',jsx:'automatic',tsconfig:root+'/tsconfig.json',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'stubs',setup(b){
b.onResolve({filter:/components\/toast$/},()=>({path:'toast',namespace:'stub'}));b.onResolve({filter:/^next\/navigation$/},()=>({path:'nav',namespace:'stub'}));b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'stub'}));b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:a.path==='toast'?'export const useToast=()=>({showToast:(...a)=>window.notices.push(a)})':a.path==='nav'?'export const useRouter=()=>({refresh(){window.refreshed=true}})':'import React from"react";export default function Link({children,...p}){return <a {...p}>{children}</a>}',loader:'tsx',resolveDir:root}));}}]});
const cssDir=path.join(root,'.next/static/css'),css=fs.existsSync(cssDir)?fs.readdirSync(cssDir).filter(f=>f.endsWith('.css')).map(f=>fs.readFileSync(path.join(cssDir,f),'utf8')).join('\n'):'';
const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--no-sandbox']});const results=[];
try{for(const width of [320,1440])for(const theme of ['light','dark'])for(const mode of ['editor','draft-editor','send','defaults','inbox','approval','drive','manage','automation']){
 const p=await b.newPage({viewport:{width,height:1000}});p.setDefaultTimeout(8000);const errors=[],writes=[];p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>{window.notices=[];window.apiFailure='hang';window.apiReads=0;window.apiWrites=0;window.sentBodies=[];window.hangingReads=[];
 const timeout=AbortSignal.timeout.bind(AbortSignal);AbortSignal.timeout=ms=>timeout(!window.keepDeadline&&(window.apiFailure==='hang'||window.apiFailure==='body-hang')?150:ms);
 const original=window.fetch;window.fetch=async(input,init={})=>{const url=String(input);if(!url.startsWith('/api/'))return original(input,init);const method=init.method||'GET';if(method==='GET')window.apiReads++;else{window.apiWrites++;window.sentBodies.push(JSON.parse(init.body||'{}'));}if(window.apiFailure==='hang')return new Promise((resolve,reject)=>{if(!init.signal)return;const abort=()=>reject(init.signal.reason);init.signal.addEventListener('abort',abort,{once:true});if(init.signal.aborted)abort()});if(window.apiFailure==='network')throw new TypeError('Synthetic offline');if(window.apiFailure==='body-hang')return new Response(new ReadableStream({start(controller){init.signal?.addEventListener('abort',()=>controller.error(init.signal.reason),{once:true})}}),{headers:{'Content-Type':'application/json'}});return original(input,init)};});
 await p.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!=='https://report-recovery.test')return route.abort();if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:`<html data-site-area="workspace" data-site-theme="${theme}"><body class="nre-brand-theme" style="font-family:Arial,sans-serif"><div id="root"></div></body></html>`});
 if(!u.pathname.startsWith('/api/'))return route.fulfill({body:''});if(req.method()!=='GET')writes.push(req.postDataJSON());const state=await p.evaluate(()=>({mode:new URLSearchParams(location.search).get('mode'),bad:window.badPublish,work:window.inboxWork}));
 if(state.mode==='editor'||state.mode==='draft-editor'){if(req.method()==='PATCH')return state.bad?route.fulfill({contentType:'text/html',body:'<h1>Interruption</h1>'}):route.fulfill({json:{ok:true,publishedAt:'2026-07-20T14:00:00.000Z'}});return route.fulfill({json:{ok:true,share:await p.evaluate(()=>window.share),campaigns:[],adSets:[]}});}
 if(state.mode==='send')return route.fulfill({json:req.method()==='POST'?{accepted:true}:{digest:'audit-digest',recipients:{to:['client@example.test'],cc:[],bcc:[]},replyTo:'owner@example.test',verified:true,clientName:'Audit business',subject:'Audit report',defaultMessage:'Audit message',hasAttachment:true,acceptedCount:0,pending:null}});
 if(state.mode==='defaults')return route.fulfill({json:{profile:{version:'v1',settings:{to:['client@example.test'],cc:[],bcc:[],message:'Reusable note',attachPptx:true}}}});
 if(state.mode==='approval'){
  if(req.method()==='POST')return route.fulfill({json:{ok:true}});
  const approved=writes.some(body=>body.action==='approve');
  const sent=writes.some(body=>body.action==='send');
  const item={id:'sample-run',clientId:'audit-client',clientName:'Example Studio',status:sent?'SENT':approved?'APPROVED':'READY',
   dueAt:'2026-11-12T12:00:00Z',timezone:'UTC',cadence:'WEEKLY',recipients:['owner@example.test'],
   report:{id:'audit-report',displayName:'Weekly report',status:'COMPLETE',digest:'reviewed-content'},
   canApprove:!approved,canSend:approved&&!sent};
  return route.fulfill({json:{items:[item],counts:{todo:1,ready:+!approved,approved:+approved,working:0,attention:0,history:0},
   page:1,pages:1,total:1,health:{configured:true,healthy:true,lastTickAt:null}}});
 }
 if(state.mode==='inbox')return route.fulfill({json:{items:state.work?[{id:'audit-run',clientId:'audit-client',clientName:'Audit business',status:'GENERATING',dueAt:'2026-07-20T12:00:00Z',timezone:'UTC',cadence:'WEEKLY',recipients:['client@example.test'],report:null}]:[],counts:{todo:0,ready:0,approved:0,working:0,attention:0,history:0},page:1,pages:1,total:0,health:{configured:true,healthy:true,lastTickAt:null}}});
 if(state.mode==='drive')return route.fulfill({json:{url:'https://docs.google.com/presentation/d/audit/edit',shareByLink:req.postDataJSON().shareByLink}});
 if(state.mode==='manage')return route.fulfill({status:409,json:{error:'Synthetic conflict'}});
 return route.fulfill({json:{cycleToken:'cycle',source:'META',reportType:'WEEKLY',current:null,schedules:[]}});});
 await p.goto('https://report-recovery.test/?mode='+mode);if(css)await p.addStyleTag({content:css});await p.addScriptTag({path:path.join(out,'fixture.js')});await p.evaluate(()=>window.mount());
 const recover=()=>p.evaluate(()=>{window.apiFailure='ok'});
 if(mode==='editor'||mode==='draft-editor'){
  await p.getByRole('alert').waitFor();assert.equal(errors.length,0);await recover();await p.getByRole('button',{name:'Retry loading report'}).click();await p.getByLabel('Client / account name',{exact:true}).fill('Edited audit name');assert.equal(await p.getByText('Changes update this draft’s browser report and saved PowerPoint. Review both before sending.',{exact:true}).count(),mode==='draft-editor'?1:0);
  await p.evaluate(()=>{window.badPublish=true});await p.getByRole('button',{name:mode==='draft-editor'?'Save changes':'Publish changes',exact:true}).click();await p.waitForFunction(()=>window.notices.length===1);assert(!await p.getByText(mode==='draft-editor'?'✓ Saved successfully':'✓ Published successfully',{exact:true}).count());assert.equal(await p.getByLabel('Client / account name',{exact:true}).inputValue(),'Edited audit name');
  await p.evaluate(()=>{window.badPublish=false;window.apiFailure='body-hang'});await p.getByRole('button',{name:mode==='draft-editor'?'Save changes':'Publish changes',exact:true}).click();await p.waitForFunction(()=>window.notices.length===2);assert(!await p.getByText(mode==='draft-editor'?'✓ Saved successfully':'✓ Published successfully',{exact:true}).count());assert(await p.getByRole('button',{name:mode==='draft-editor'?'Save changes':'Publish changes',exact:true}).isEnabled());
  await recover();await p.getByRole('button',{name:mode==='draft-editor'?'Save changes':'Publish changes',exact:true}).click();await p.getByText(mode==='draft-editor'?'✓ Saved successfully':'✓ Published successfully',{exact:true}).waitFor();assert.equal(writes.at(-1).shareReview.cover.accountName,'Edited audit name');
 }else if(mode==='send'){
  await p.getByRole('button',{name:'Review & send',exact:true}).click();await p.getByRole('alert').waitFor();await recover();await p.getByRole('button',{name:'Reload settings',exact:true}).click();await p.getByLabel('To',{exact:true}).waitFor();assert.equal(await p.locator('details').getAttribute('open'),null);
  await p.getByText('CC / BCC · optional',{exact:true}).click();await p.getByLabel('BCC · hidden from other recipients',{exact:true}).fill('private@example.test');await p.getByLabel('I reviewed this report and checked the recipients.').check();await p.evaluate(()=>{window.apiFailure='hang'});await p.getByRole('button',{name:'Send report',exact:true}).click();await p.getByText('Sending could not be confirmed.',{exact:false}).waitFor();await recover();await p.getByRole('button',{name:'Retry this send',exact:true}).click();await p.getByRole('button',{name:'Review & send',exact:true}).waitFor();const bodies=await p.evaluate(()=>window.sentBodies);assert.deepEqual(bodies[0],bodies[1]);assert.equal(bodies[1].bcc[0],'private@example.test');assert(await p.evaluate(()=>window.refreshed));
 }else if(mode==='defaults'){
  await p.getByRole('button',{name:'Saved recipients',exact:true}).click();await p.getByRole('alert').waitFor();await recover();await p.getByRole('button',{name:'Retry loading',exact:true}).click();await p.getByLabel('To',{exact:true}).fill('edited@example.test');await p.evaluate(()=>{window.apiFailure='hang'});await p.getByRole('button',{name:'Save email defaults',exact:true}).click();await p.getByRole('alert').waitFor();assert.equal(await p.getByLabel('To',{exact:true}).inputValue(),'edited@example.test');assert(await p.getByRole('button',{name:'Save email defaults',exact:true}).isEnabled());await recover();await p.getByRole('button',{name:'Save email defaults',exact:true}).click();await p.getByText('Email defaults saved.',{exact:true}).waitFor();assert.equal(writes.at(-1).settings.to[0],'edited@example.test');
 }else if(mode==='inbox'){
  await p.getByRole('alert').waitFor();await recover();await p.getByRole('button',{name:'Refresh',exact:true}).click();await p.getByText('Loading reports…',{exact:true}).waitFor({state:'hidden'});assert.equal(await p.getByRole('alert').count(),0);assert(await p.getByRole('button',{name:'Refresh',exact:true}).isEnabled());
  await p.clock.install();await p.evaluate(()=>{window.inboxWork=true});await p.getByRole('button',{name:'Refresh',exact:true}).click();await p.getByRole('heading',{name:'Audit business',exact:true}).waitFor();await p.evaluate(()=>{window.keepDeadline=true;window.apiFailure='body-hang'});await p.getByRole('button',{name:'Refresh',exact:true}).click();await p.getByText('Loading reports…',{exact:true}).waitFor();const reads=await p.evaluate(()=>window.apiReads);await p.clock.runFor(30000);assert.equal(await p.evaluate(()=>window.apiReads),reads,'Polling must let the current read finish or time out');await p.evaluate(()=>{window.apiFailure='ok';dispatchEvent(new Event('focus'))});await p.getByText('Loading reports…',{exact:true}).waitFor({state:'hidden'});assert.equal(await p.getByRole('alert').count(),0);
 }else if(mode==='approval'){
  await p.getByRole('alert').waitFor();
  await recover();
  const button=name=>p.getByRole('button',{name,exact:true});
  await button('Refresh').click();
  await p.getByText('Add Google Slides before sending (optional)').click();
  const approve=button('Approve for Google Slides');
  assert(await approve.isDisabled() && await button('Send report').isDisabled());
  await p.getByLabel('I reviewed this report and its recipients.').check();
  assert(await button('Send report').isEnabled());
  await approve.click();
  const send=button('Send approved report');
  await send.waitFor();
  assert.deepEqual(writes,[{action:'approve',runId:'sample-run',digest:'reviewed-content',reviewed:true}]);
  await p.getByText('Approved. Nothing has been emailed.',{exact:false}).waitFor();
  if(width===320)await p.screenshot({path:path.join(out,`approved-${theme}-320.png`),fullPage:true});
  await send.click();
  await p.getByText('Email accepted by the provider',{exact:false}).waitFor();
  await send.waitFor({state:'detached'});
  assert.equal(writes.length,2);
  assert.deepEqual(writes[1],{action:'send',runId:'sample-run'});
 }else if(mode==='drive'){
  await p.getByText('Add Google Slides (optional)',{exact:true}).click();
  const destination=p.getByLabel('Save in a specific folder');
  const sharing=p.getByLabel('Allow anyone with the link to view this copy');
  const folder=p.getByLabel('Google Drive folder link',{exact:true});
  const save=p.getByRole('button',{name:'Save approved copy to Drive',exact:true});
  assert(!await destination.isChecked() && !await sharing.isChecked());
  await destination.check();
  await folder.fill('https://drive.google.com/drive/folders/folder-audit');
  await sharing.check();
  await save.click();
  await p.getByText('Saving could not be confirmed.',{exact:false}).waitFor();
  assert(await destination.isChecked());
  assert.equal(await folder.inputValue(),'https://drive.google.com/drive/folders/folder-audit');
  assert(!await sharing.isChecked());
  await recover();
  await save.click();
  await p.getByText('Saved without link sharing.',{exact:false}).waitFor();
  assert.deepEqual(writes[0],{folderId:'folder-audit',shareByLink:false});
  assert(!await p.evaluate(()=>window.saved));
  assert(await p.getByText('Open saved slides').isVisible());
  assert(!await destination.isChecked());
  await sharing.check();
  await save.click();
  await p.getByText('Saved with link sharing. Nothing has been sent.',{exact:true}).waitFor();
  assert.deepEqual(writes[1],{folderId:'root',shareByLink:true});
  assert(await p.evaluate(()=>window.saved));
  assert(!await sharing.isChecked());
  assert.equal(await p.getByText('Open saved slides').count(),0);
 }else if(mode==='manage'){
  await p.getByRole('button',{name:'Rename',exact:true}).click();await p.getByLabel('Report name',{exact:true}).fill('Renamed report');await p.getByRole('button',{name:'Save name',exact:true}).click();await p.getByRole('alert').waitFor();assert(await p.getByRole('button',{name:'Save name',exact:true}).isEnabled());assert.equal(await p.getByLabel('Report name',{exact:true}).inputValue(),'Renamed report');
 }else{
  await p.getByRole('button',{name:'Link automatic drafts',exact:true}).click();await p.getByRole('alert').waitFor();await recover();await p.getByRole('button',{name:'Close automatic drafts',exact:true}).click();await p.getByRole('button',{name:'Link automatic drafts',exact:true}).click();await p.getByLabel('Draft automation').waitFor();await p.getByRole('button',{name:'Save automation link',exact:true}).click();await p.getByText('Automation unlinked. The task keeps its due dates.',{exact:true}).waitFor();
 }
 assert.deepEqual(errors,[]);assert(!await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth));if(width===320)await p.screenshot({path:path.join(out,`${mode}-${theme}-${width}.png`),fullPage:true});results.push({mode,width,theme,passed:true});await p.close();
}}finally{await b.close();fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));}console.log(JSON.stringify({checks:results.length,results},null,2));
})().catch(error=>{console.error(error);process.exitCode=1});
