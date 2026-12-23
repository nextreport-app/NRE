// Rendered email layout only: all network requests are blocked; nothing is sent.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module'),assert=require('node:assert/strict');
const root=process.cwd(),r=createRequire(path.join(root,'package.json')),{chromium}=r('playwright');
const out=process.env.NRE_BROWSER_OUTPUT||path.join(root,'storage/browser-checks/report-email');fs.mkdirSync(out,{recursive:true});
(async()=>{
await r('esbuild').build({stdin:{contents:`import{buildReportEmailHtml}from'./src/lib/email-template';export{buildReportEmailHtml}`,loader:'ts',resolveDir:root},bundle:true,platform:'node',format:'cjs',outfile:path.join(out,'email-builder.cjs'),tsconfig:root+'/tsconfig.json'});
const{buildReportEmailHtml}=require(path.join(out,'email-builder.cjs')),b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--no-sandbox']});const results=[];
try{for(const width of [320,390,768,1440])for(const long of [false,true]){
 const p=await b.newPage({viewport:{width,height:900}});await p.route('**/*',route=>{const u=new URL(route.request().url());return u.hostname==='nextreport.net'&&u.pathname==='/brand/nextreport-wordmark.png'?route.fulfill({body:fs.readFileSync(path.join(root,'public',u.pathname)),contentType:'image/png'}):route.abort()});
 const props={clientName:long?'AuditBusiness'.repeat(12):'Audit Business',reportType:'Weekly',platform:'META',dateRange:'December 14 - December 20',shareLink:'https://nextreport.net/r/audit-only',...(long?{driveLink:'https://docs.google.com/presentation/d/audit/edit'}:{}),senderName:'Audit owner',message:'Hi <team>,\n\nHere is your report.\n\n'+(long?'reference'.repeat(80):'View the live report here:\nhttps://nextreport.net/r/audit-only'),attachmentIncluded:long};
 const html=buildReportEmailHtml(props);fs.writeFileSync(path.join(out,`email-${long?'long':'short'}.html`),html);await p.setContent(html);
 const data=await p.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,links:[...document.querySelectorAll('a')].map(a=>({text:a.textContent.trim(),href:a.href})),text:document.body.innerText}));
 assert(data.scrollWidth<=width,`Email overflows at ${width}: ${data.scrollWidth}`);assert.equal(data.links.filter(a=>a.href===props.shareLink).length,1);assert(data.text.includes('Hi <team>'));assert.equal(await p.locator('team').count(),0);assert.equal(data.links.filter(a=>a.text==='Open Google Slides').length,long?1:0);assert.equal(data.text.includes('PowerPoint attached to this email.'),long);
 if(width===320)await p.screenshot({path:path.join(out,`email-${long?'long':'short'}-${width}.png`),fullPage:true});results.push({width,long,scrollWidth:data.scrollWidth,links:data.links,passed:true});await p.close();
}}finally{await b.close();fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));}console.log(JSON.stringify({checks:results.length,results},null,2));
})().catch(error=>{console.error(error);process.exitCode=1});
