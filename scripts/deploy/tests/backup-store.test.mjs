import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {uploadBackup,expiredBackups} from '../hostinger-backup-store.mjs';
const pathname='nextreport-backups/nextreport-20261215T120000Z.tar.enc';
const encrypted=Buffer.from('synthetic encrypted backup');
const expectedHash=createHash('sha256').update(encrypted).digest('hex');
test('retention ignores reports and unrelated objects',()=>{
 const blobs=Array.from({length:16},(_,i)=>({pathname:`nextreport-backups/nextreport-202612${String(i+1).padStart(2,'0')}T120000Z.tar.enc`,uploadedAt:new Date(2026,11,i+1),url:'private:'+i}));
 assert.equal(expiredBackups([...blobs,{pathname:'reports/report.pptx',uploadedAt:new Date()}]).length,2);
 assert.ok(expiredBackups(blobs).every(x=>x.pathname.startsWith('nextreport-backups/')));
});
test('upload uses private access, verifies ciphertext, and prunes only after successful readback',async()=>{
 let deletes=0;
 const client={
  put:async(path,stream,options)=>{assert.equal(path,pathname);assert.equal(options.access,'private');return {pathname,url:'private-backup'};},
  get:async()=>({statusCode:200,stream:(async function*(){yield encrypted;})()}),
  list:async()=>({blobs:[],hasMore:false}), del:async()=>{deletes++;}
 };
 const result=await uploadBackup({pathname,expectedHash,stream:null,client});
 assert.equal(result.verified,true);assert.equal(result.bytes,encrypted.length);assert.equal(deletes,0);
 client.get=async()=>({statusCode:200,stream:(async function*(){yield Buffer.from('corrupted');})()});
 client.list=async()=>{throw Error('must not prune before verification');};
 await assert.rejects(uploadBackup({pathname,expectedHash,stream:null,client}),/mismatch/);
 assert.equal(deletes,0);
});
