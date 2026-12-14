const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,writeFileSync,readFileSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const {spawnSync}=require('node:child_process');
const root=resolve(__dirname,'..');
const inline=readFileSync(join(root,'hostinger-export-vercel-env.sh'),'utf8').split("<<'JS'\n")[1].split('\nJS')[0];
for(const mode of ['standalone','export']) test(mode+' rejects placeholders without exposing values',()=>{
 const dir=mkdtempSync(join(tmpdir(),'env-audit-')); const file=join(dir,'fixture.env');
 const run=contents=>{
  writeFileSync(file,contents);
  const result=spawnSync(process.execPath,mode==='export'?['-',file]:[join(root,'hostinger-check-env.cjs'),file],{input:mode==='export'?inline:undefined,encoding:'utf8'});
  assert.ok(!result.stdout.includes('synthetic-private-value'));
  return result;
 };
 try {
  const valid='DATABASE_URL=synthetic-private-value\nNEXTAUTH_SECRET=synthetic-private-value\nBLOB_READ_WRITE_TOKEN=synthetic-private-value\n';
  assert.equal(run(valid).status,0);
  for(const marker of ['[SENSITIVE]','[REDACTED]']) {
   const result=run(valid+'META_TOKEN_ENCRYPTION_KEY="'+marker+'"\n');
   assert.equal(result.status,1); assert.match(result.stdout,/WITHHELD: META_TOKEN_ENCRYPTION_KEY/);
  }
  for(const key of ['DATABASE_URL','NEXTAUTH_SECRET','BLOB_READ_WRITE_TOKEN']) assert.equal(run(valid.replace(new RegExp(key+'=.*\\n'),'')).status,1);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
