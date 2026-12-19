import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {join,resolve} from 'node:path';import {tmpdir} from 'node:os';import {spawnSync} from 'node:child_process';
test('connection diagnosis is GET-only, redacts responses and identifies an unauthorized feed',()=>{
 const dir=mkdtempSync(join(tmpdir(),'repair-connections-'));
 try {
  const preload=join(dir,'fetch.mjs');
  writeFileSync(preload,`globalThis.fetch=async(url,options)=>{if(options.method&&options.method!=='GET')throw Error('Mutation forbidden');if(options.redirect!=='error')throw Error('Credential redirect forbidden');if(/[\\r\\n]/.test(options.headers.Authorization))throw Error('Unnormalized credential');const name=String(url);if(name.includes('api.github.com'))return Response.json([]);if(name.endsWith('quality-incidents'))return Response.json(process.env.TEST_STATUS==='401'?{error:'PRIVATE_CUSTOMER_CONTENT'}:{incidents:[]},{status:Number(process.env.TEST_STATUS)});return Response.json({production:true,revision:'a'.repeat(40)});};`);
  for(const status of ['200','401']){
   const run=spawnSync(process.execPath,['--import',preload,resolve('scripts/agents/check-repair-connections.mjs')],{encoding:'utf8',env:{...process.env,GITHUB_REPOSITORY:'synthetic/repo',GH_TOKEN:'synthetic-github',QUALITY_AGENT_READ_TOKEN:' \r\n'+'synthetic-read-token'.repeat(3)+'\r\n ',QUALITY_AGENT_WORKER_TOKEN:' '+'synthetic-worker-token'.repeat(3)+'\n',TEST_STATUS:status}});
   assert.equal(run.status,status==='200'?0:1,run.stderr);
   if(status==='401'){assert.match(run.stderr,/::error title=Repair connection check::Incident feed: HTTP 401/);assert.match(run.stderr,/must match/);}else assert.match(run.stdout,/No issues, labels, quota reservations, model calls or emails/);
   for(const value of ['PRIVATE_CUSTOMER_CONTENT','synthetic-read-token','synthetic-worker-token','synthetic-github'])assert.ok(!(run.stdout+run.stderr).includes(value));
  }
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('network annotations report only an allowlisted failure code and public host',()=>{
 const dir=mkdtempSync(join(tmpdir(),'repair-network-'));
 try{
  const preload=join(dir,'fetch.mjs');writeFileSync(preload,`globalThis.fetch=async(url)=>{if(String(url).includes('api.github.com'))return Response.json([]);throw new TypeError('PRIVATE_TOKEN_MUST_NOT_BE_PRINTED',{cause:{code:'UND_ERR_CONNECT_TIMEOUT'}});};`);
  const run=spawnSync(process.execPath,['--import',preload,resolve('scripts/agents/check-repair-connections.mjs')],{encoding:'utf8',env:{...process.env,GITHUB_REPOSITORY:'synthetic/repo',GH_TOKEN:'synthetic-github',QUALITY_AGENT_READ_TOKEN:'synthetic-read-token'.repeat(3),QUALITY_AGENT_WORKER_TOKEN:'synthetic-worker-token'.repeat(3)}});
  assert.equal(run.status,1);assert.match(run.stderr,/Incident feed \(nextreport.net\): UND_ERR_CONNECT_TIMEOUT/);assert.ok(!run.stderr.includes('PRIVATE_TOKEN_MUST_NOT_BE_PRINTED'));
 }finally{rmSync(dir,{recursive:true,force:true})}
});
