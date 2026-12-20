const {test}=require('node:test'),assert=require('node:assert/strict');
const {configurationChecks,publicChecks,inspectOwner,backupHealthy}=require('../hostinger-net-final-audit.cjs');
test('protected values are compared without exposing their values',()=>{
 const original={AUTH_SECRET:'synthetic-private',RESEND_API_KEY:'synthetic-private',NEXTAUTH_URL:'https://nextreport.in'};
 const next={...original,NEXTAUTH_URL:'https://nextreport.net',AUTH_URL:'https://nextreport.net',NEXT_PUBLIC_APP_URL:'https://nextreport.net',NEXTREPORT_APP_ORIGIN:'https://nextreport.net',ADMIN_EMAILS:'nextreport.net@gmail.com'};
 for(const key of ['CONTACT','DEMO','NEWSLETTER','SUPPORT','BILLING','REPORTS','SIGNUP','SUBSCRIPTION','TEMPLATE'])next[key+'_NOTIFY_EMAILS']='nextreport.net@gmail.com';
 assert.ok(configurationChecks(next,original).every(item=>item.ok));
 const failed=configurationChecks({...next,AUTH_SECRET:'changed'},original);assert.ok(failed.some(item=>!item.ok));assert.ok(!JSON.stringify(failed).includes('synthetic-private'));
 next.SUPPORT_NOTIFY_EMAILS='nextreport.in@gmail.com';assert.ok(configurationChecks(next,original).some(item=>!item.ok));
});
test('audit makes only GET requests and unsigned empty callback probes, never follows credential redirects',async()=>{
 const calls=[];
 const results=await publicChecks({settings:{QUALITY_AGENT_READ_TOKEN:'synthetic-read',QUALITY_AGENT_WORKER_TOKEN:'synthetic-worker'},fetcher:async(url,options)=>{
  calls.push({url,options});assert.equal(options.redirect,'manual');
  if(url.includes('/api/internal/')){assert.equal(new URL(url).origin,'https://nextreport.net');assert.equal(options.method,'GET');assert.match(options.headers.Authorization,/Bearer synthetic-/);return Response.json({private:'never printed'});}
  assert.equal(options.headers.Authorization,undefined);
  if(options.method==='POST'){
   assert.equal(options.body,'{}');const error=url.includes('/payments/')?'Signature mismatch':url.includes('/social/')?'Invalid signed request':'Missing signed_request';return Response.json({error},{status:400});
  }
  if(url.includes('/r/migration-audit-probe'))return new Response('',{status:308,headers:{location:'https://nextreport.net/r/migration-audit-probe?check=1'}});
  return new Response('nextreport.net');
 }});
 assert.ok(results.every(item=>item.ok));assert.equal(calls.filter(c=>c.options.method==='POST').length,6);assert.ok(!JSON.stringify(results).includes('synthetic-read'));
});
test('missing credentials, failures and wrong responses produce attention without response bodies',async()=>{
 const results=await publicChecks({fetcher:async()=>new Response('synthetic-private-details',{status:503})});assert.ok(results.every(item=>!item.ok));assert.ok(!JSON.stringify(results).includes('synthetic-private-details'));
});
test('owner check uses an enforced read-only transaction and compares the preserved User ID',async()=>{
 const queries=[];const row={id:'original-owner',verified:true,oldOwners:0,clients:1,reports:4,googleIdentities:2};
 const client={query:async(sql,args)=>{queries.push({sql,args});return{rows:sql.startsWith('SELECT')?[row]:[]}}};
 assert.equal((await inspectOwner(client,'original-owner')).ok,true);assert.equal(queries[0].sql,'BEGIN READ ONLY');assert.equal(queries.at(-1).sql,'COMMIT');assert.ok(!queries.some(q=>/\b(INSERT|DELETE|UPDATE)\b/.test(q.sql)));
 assert.equal((await inspectOwner(client,'wrong-owner')).ok,false);
});
test('stale or mismatched backups are not reported as verified',()=>{
 const now=Date.now(),state={createdAt:new Date(now).toISOString(),offServerVerified:true,restoreVerified:true,encryptedSha256:'a'.repeat(64),restoredSha256:'a'.repeat(64)};
 assert.ok(backupHealthy(state,now));assert.equal(backupHealthy({...state,restoredSha256:'b'.repeat(64)},now),false);assert.equal(backupHealthy({...state,createdAt:new Date(now-37*3600000).toISOString()},now),false);
});
