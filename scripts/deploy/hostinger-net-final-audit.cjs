#!/usr/bin/env node
/** Read-only domain migration audit. No test emails, jobs or signed provider events. */
const fs=require('node:fs'),path=require('node:path');
const {parseEnv}=require('node:util');
const {spawnSync}=require('node:child_process');
const ORIGIN='https://nextreport.net',OWNER='nextreport.net@gmail.com',OLD='nextreport.in@gmail.com';
const CONTROL='/opt/nextreport/control';
const NOTIFY=['CONTACT_NOTIFY_EMAILS','DEMO_NOTIFY_EMAILS','NEWSLETTER_NOTIFY_EMAILS','SUPPORT_NOTIFY_EMAILS','BILLING_NOTIFY_EMAILS','REPORTS_NOTIFY_EMAILS','SIGNUP_NOTIFY_EMAILS','SUBSCRIPTION_NOTIFY_EMAILS','TEMPLATE_NOTIFY_EMAILS'];
const ALLOWED=new Set([...NOTIFY,'NEXTAUTH_URL','AUTH_URL','NEXT_PUBLIC_APP_URL','NEXTREPORT_APP_ORIGIN','ADMIN_EMAILS','SOCIAL_PROOF_USER_EMAIL']);
const report=(label,ok)=>({label,ok:Boolean(ok)});
function configurationChecks(settings,original){
 const results=[];
 results.push(report('All canonical origin settings use .net',['NEXTAUTH_URL','AUTH_URL','NEXT_PUBLIC_APP_URL','NEXTREPORT_APP_ORIGIN'].every(key=>settings[key]===ORIGIN)));
 results.push(report('All internal notification channels use the new Gmail',NOTIFY.every(key=>{const recipients=(settings[key]||'').split(',').map(v=>v.trim().toLowerCase()).filter(Boolean);return recipients.length===1&&recipients[0]===OWNER;})));
 const admins=(settings.ADMIN_EMAILS||'').split(',').map(v=>v.trim().toLowerCase());
 results.push(report('Owner administrator routing is updated',admins.includes(OWNER)&&!admins.includes(OLD)));
 results.push(report('Other configuration values are preserved',Object.keys({...original,...settings}).filter(key=>!ALLOWED.has(key)).every(key=>original[key]===settings[key])));
 return results;
}
async function publicChecks({fetcher=fetch,settings={}}={}){
 const results=[];
 async function check(label,url,{post=false,credential,expected=200,location,contains,jsonError}={}){
  try{
   const response=await fetcher(url,{method:post?'POST':'GET',headers:{'User-Agent':'NextReport-Migration-Audit',...(post?{'Content-Type':'application/json'}:{}),...(credential?{Authorization:`Bearer ${credential}`}:{})},...(post?{body:'{}'}:{}),redirect:'manual',signal:AbortSignal.timeout(20000)});
   let ok=response.status===expected;
   if(location)ok=ok&&response.headers.get('location')===location;
   if(contains||jsonError){const body=await response.text();ok=ok&&(contains?body.includes(contains):JSON.parse(body).error===jsonError);}
   else await response.body?.cancel();
   results.push(report(label,ok));
  }catch{results.push(report(label,false));}
 }
 for(const name of ['','/login','/contact','/book-demo','/privacy','/terms','/data-deletion','/sitemap.xml','/robots.txt'])await check('Public '+(name||'/'),ORIGIN+name,{contains:'nextreport.net'});
 const probe='/r/migration-audit-probe?check=1';
 for(const domain of ['nextreport.in','www.nextreport.in','www.nextreport.net'])await check('Path/query redirect '+domain,`https://${domain}${probe}`,{expected:308,location:ORIGIN+probe});
 for(const domain of ['nextreport.net','nextreport.in']){
  await check('Unsigned payment rejected '+domain,`https://${domain}/api/payments/webhook`,{post:true,expected:400,jsonError:'Signature mismatch'});
  await check('Unsigned Meta deletion rejected '+domain,`https://${domain}/api/meta/data-deletion`,{post:true,expected:400,jsonError:'Missing signed_request'});
  await check('Unsigned Social deletion rejected '+domain,`https://${domain}/api/social/meta/data-deletion`,{post:true,expected:400,jsonError:'Invalid signed request'});
 }
 for(const [key,endpoint]of [['QUALITY_AGENT_READ_TOKEN','quality-incidents'],['QUALITY_AGENT_WORKER_TOKEN','quality-recovery']]){
  if(settings[key])await check('Read-only authentication '+endpoint,`${ORIGIN}/api/internal/${endpoint}`,{credential:settings[key]});
  else results.push(report('Read-only authentication '+endpoint,false));
 }
 return results;
}
async function inspectOwner(client,expectedId){
 await client.query('BEGIN READ ONLY');
 try{
  const rows=await client.query(`SELECT u.id,u."emailVerified" IS NOT NULL AS verified,
   (SELECT count(*)::int FROM "User" WHERE lower(email)=$2) AS "oldOwners",
   (SELECT count(*)::int FROM "Client" WHERE "userId"=u.id) AS clients,
   (SELECT count(*)::int FROM "Report" r JOIN "Client" c ON c.id=r."clientId" WHERE c."userId"=u.id) AS reports,
   (SELECT count(*)::int FROM "Account" WHERE "userId"=u.id AND provider='google') AS "googleIdentities",
   (SELECT "checkedAt" FROM "ReportSchedulerState" WHERE id='main') AS "lastSchedulerTick"
   FROM "User" u WHERE lower(u.email)=$1`,[OWNER,OLD]);
  await client.query('COMMIT');
  const owner=rows.rows[0];
  return {ok:rows.rows.length===1&&owner.id===expectedId&&owner.verified&&owner.oldOwners===0,lastSchedulerTick:owner?.lastSchedulerTick??null,counts:owner?{clients:owner.clients,reports:owner.reports,googleIdentities:owner.googleIdentities}:null};
 }catch{await client.query('ROLLBACK').catch(()=>{});throw Error('Private read-only owner check failed');}
}
function backupHealthy(value,now=Date.now()){
 const age=now-Date.parse(value.createdAt);
 return value.offServerVerified===true&&value.restoreVerified===true&&typeof value.encryptedSha256==='string'&&/^[a-f0-9]{64}$/.test(value.encryptedSha256)&&value.restoredSha256===value.encryptedSha256&&Number.isFinite(age)&&age>=0&&age<=36*3600000;
}
function command(args){const result=spawnSync('systemctl',args,{encoding:'utf8',timeout:20000});if(result.status!==0)throw Error('Service status unavailable');return result.stdout.trim();}
async function main(){
 if(process.getuid?.()!==0)throw Error('Use the Hostinger root console.');
 const results=[];
 const settings=parseEnv(fs.readFileSync(CONTROL+'/production.hostinger.env','utf8'));
 const state=JSON.parse(fs.readFileSync(CONTROL+'/net-6c84273b060452258bd1b3ac838a5b46bc52603b.json','utf8'));
 if(state.status!=='active'||!state.owner?.id)throw Error('Expected completed migration state is missing.');
 const directory=state.rollbackDirectory;
 if(path.dirname(directory)!==CONTROL||!/^net-cutover-\d{8}T\d{6}Z$/.test(path.basename(directory)))throw Error('Private snapshot location needs review.');
 const manifest=JSON.parse(fs.readFileSync(path.join(directory,'files.json'),'utf8'));
 const snapshot=manifest[CONTROL+'/production.hostinger.env']?.snapshot;
 if(!/^file-\d+$/.test(snapshot||''))throw Error('Original configuration snapshot is missing.');
 const original=parseEnv(fs.readFileSync(path.join(directory,snapshot),'utf8'));
 results.push(...configurationChecks(settings,original));
 const live=command(['show','nextreport','--property=WorkingDirectory','--value']);
 if(path.dirname(live)!=='/opt/nextreport/releases'||!fs.existsSync(path.join(live,'.next/BUILD_ID')))throw Error('Expected built release is missing.');
 results.push(report('Web service active',command(['is-active','nextreport'])==='active'));
 console.log('Live release: '+path.basename(live));
 const sender=fs.readFileSync(path.join(live,'src/lib/email.ts'),'utf8');
 results.push(report('Application sender is hello@nextreport.net',sender.includes('NextReport <hello@nextreport.net>')));
 const cron=fs.readFileSync('/opt/nextreport/ops/cron-runner.mjs','utf8');
 const ready=fs.readFileSync('/opt/nextreport/ops/wait-ready.py','utf8');
 const backup=fs.readFileSync('/opt/nextreport/ops/backup.py','utf8');
 results.push(report('Stable operations helpers use .net',cron.includes("Host: 'nextreport.net'")&&ready.includes("'Host':'nextreport.net'")));
 results.push(report('Encrypted backup includes .net configuration and certificate',backup.includes("Path('/etc/nginx/sites-available/nextreport-net')")&&backup.includes("Path('/etc/ssl/nextreport-net')")));
 const value=JSON.parse(fs.readFileSync('/var/lib/nextreport-backup/status.json','utf8'));
 results.push(report('Recent off-server backup passed restore verification',backupHealthy(value)));
 for(const job of ['scheduler','monitoring','cleanup','trials','digest','crm','backup']){
  try{
   const unit=`nextreport-${job}`;
   const enabled=command(['is-enabled',unit+'.timer']),active=command(['is-active',unit+'.timer']);
   const result=command(['show',unit+'.service','--property=Result','--value']);
   results.push(report(job+' timer enabled/active and last service result successful',['enabled','enabled-runtime'].includes(enabled)&&active==='active'&&result==='success'));
  }catch{results.push(report(job+' timer/service check',false));}
 }
 const key=fs.lstatSync('/etc/ssl/nextreport-net/origin.key');
 results.push(report('Origin private key remains root-only',key.isFile()&&!key.isSymbolicLink()&&key.uid===0&&(key.mode&0o077)===0));
 results.push(report('Temporary certificate/key transfer copies removed',['nextreport-net-origin.key','nextreport-net-origin.pem'].every(name=>!fs.existsSync('/home/nextreport-transfer/domain-migration/'+name))));
 const {Client}=require(path.join(live,'node_modules/pg'));
 const client=new Client({connectionString:settings.DIRECT_URL||settings.DATABASE_URL});
 try{
  await client.connect();const owner=await inspectOwner(client,state.owner.id);
  results.push(report('Verified new owner uses the original User ID; old primary email absent',owner.ok));
  if(owner.counts)console.log('Preserved account counts: '+JSON.stringify(owner.counts));
  if(settings.REPORT_SCHEDULER_ENABLED==='true'){
   const age=Date.now()-Date.parse(owner.lastSchedulerTick);
   results.push(report('Scheduler tick is recent',Number.isFinite(age)&&age>=0&&age<=20*60000));
  }
 }catch{results.push(report('Private read-only owner/scheduler check',false));}
 finally{await client.end().catch(()=>{});} 
 results.push(...await publicChecks({settings}));
 for(const result of results)console.log((result.ok?'PASS: ':'ATTENTION: ')+result.label);
 const failed=results.filter(result=>!result.ok).length;
 console.log(`Read-only audit complete: ${results.length-failed}/${results.length} passed.`);
 console.log('No settings changed, jobs started, payment events processed or emails sent.');
 if(failed)process.exitCode=1;
}
module.exports={configurationChecks,publicChecks,inspectOwner,backupHealthy};
if(require.main===module)main().catch(()=>{console.error('Audit could not complete. No credentials or private response bodies displayed.');process.exitCode=1;});
