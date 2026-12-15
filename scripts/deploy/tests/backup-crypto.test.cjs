const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {randomBytes}=require('node:crypto');
const {transform}=require('../hostinger-backup-crypto.cjs');
test('encrypted backups round-trip and reject tampering/wrong keys without leaving plaintext',async()=>{
 const dir=fs.mkdtempSync(join(tmpdir(),'nre-backup-'));
 try {
  const path=n=>join(dir,n);const data=randomBytes(400000);
  fs.writeFileSync(path('key'),randomBytes(32).toString('hex'));fs.writeFileSync(path('plain'),data);
  await transform('encrypt',path('plain'),path('encrypted'),path('key'));
  assert.equal(fs.statSync(path('encrypted')).mode & 0o777,0o600);
  await transform('decrypt',path('encrypted'),path('restored'),path('key'));
  assert.deepEqual(fs.readFileSync(path('restored')),data);
  await assert.rejects(transform('decrypt',path('encrypted'),path('restored'),path('key')));
  assert.deepEqual(fs.readFileSync(path('restored')),data);
  const corrupt=fs.readFileSync(path('encrypted'));corrupt[100]^=1;fs.writeFileSync(path('corrupt'),corrupt);
  await assert.rejects(transform('decrypt',path('corrupt'),path('bad-output'),path('key')));
  assert.ok(!fs.existsSync(path('bad-output')));
  fs.writeFileSync(path('wrong-key'),randomBytes(32).toString('hex'));
  await assert.rejects(transform('decrypt',path('encrypted'),path('wrong-output'),path('wrong-key')));
  assert.ok(!fs.existsSync(path('wrong-output')));
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

for(const size of [0,1]) test(`round-trips a ${size}-byte input`,async()=>{
 const dir=fs.mkdtempSync(join(tmpdir(),'nre-backup-small-'));
 try{
  fs.writeFileSync(join(dir,'key'),randomBytes(32).toString('hex'));
  const data=randomBytes(size);fs.writeFileSync(join(dir,'plain'),data);
  await transform('encrypt',join(dir,'plain'),join(dir,'enc'),join(dir,'key'));
  await transform('decrypt',join(dir,'enc'),join(dir,'dec'),join(dir,'key'));
  assert.deepEqual(fs.readFileSync(join(dir,'dec')),data);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
