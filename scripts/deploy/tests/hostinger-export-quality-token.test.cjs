const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {exportQualityToken}=require('../hostinger-export-quality-token.cjs');
test('quality credential export verifies both GET endpoints and creates an owner-only file without overwriting anything',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'quality-export-')),env=path.join(root,'production.env'),home=path.join(root,'transfer');fs.mkdirSync(home,{mode:0o700});const token='synthetic-test-read-token-only'.repeat(2);fs.writeFileSync(env,`QUALITY_AGENT_READ_TOKEN="${token}"\n`);
 const calls=[],options={settingsPath:env,transferHome:home,owner:process.getuid(),group:process.getgid(),fetcher:async(url,request)=>{calls.push({url,request});assert.equal(request.method,'GET');assert.equal(request.redirect,'error');assert.equal(request.headers.Authorization,`Bearer ${token}`);return Response.json({private:'never printed'});}};
 try {const target=await exportQualityToken(options);assert.equal(calls.length,2);assert.equal(fs.statSync(target).mode&0o777,0o600);assert.equal(fs.readFileSync(target,'utf8'),token);await assert.rejects(exportQualityToken(options),/private transfer file could not be created/);assert.equal(fs.readFileSync(target,'utf8'),token);}finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('a rejected active credential produces no transfer copy',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'quality-export-denied-')),env=path.join(root,'production.env');fs.writeFileSync(env,`QUALITY_AGENT_READ_TOKEN="${'synthetic'.repeat(5)}"\n`);
 try{await assert.rejects(exportQualityToken({settingsPath:env,transferHome:root,owner:process.getuid(),group:process.getgid(),fetcher:async()=>Response.json({error:'PRIVATE'}, {status:401})}),/HTTP 401/);assert.deepEqual(fs.readdirSync(root),['production.env']);}finally{fs.rmSync(root,{recursive:true,force:true});}
});
