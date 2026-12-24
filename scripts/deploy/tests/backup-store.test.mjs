import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {uploadBackup,pruneRestored} from '../hostinger-backup-store.mjs';

function row(day) {
  return {
    pathname: 'nextreport-backups/nextreport-202612' + String(day).padStart(2, '0') + 'T020000Z.tar.enc',
    size: 100,
    etag: 'version-' + day,
  };
}
const initial = Array.from({length:14}, (_,i) => row(i+1));

test('readback verifies private origin bytes and returns the uploaded version without pruning', async()=>{
  const stream = Buffer.from('synthetic archive');
  const expectedHash = createHash('sha256').update(stream).digest('hex');
  const {pathname,etag} = row(15);
  const client = {
    put: async (name,body,options)=>{
      assert.equal(name, pathname);
      assert.equal(options.access,'private');
      assert.equal(options.allowOverwrite,false);
      return {pathname,etag,url:'fixture'};
    },
    get: async (url,options)=>{
      assert.deepEqual(options,{access:'private',useCache:false});
      return {statusCode:200,stream:[stream]};
    },
  };
  const result = await uploadBackup({pathname,expectedHash,stream,client});
  assert.equal(result.verified,true);
  assert.equal(result.bytes,stream.length);
  assert.equal(result.etag,etag);
  client.get=async()=>({statusCode:200,stream:[Buffer.from('corrupted')]});
  await assert.rejects(uploadBackup({pathname,expectedHash,stream,client}),/mismatch/);
});

test('four failed uploads and an unknown legacy object never replace restored snapshots',async()=>{
  const deletes = [];
  const client = {
    list: async ({cursor})=>cursor
      ? {blobs:[row(15),row(16),row(17),row(18),row(19)],hasMore:false}
      : {blobs:[{pathname:'reports/media.pptx'},row(0),...initial],hasMore:true,cursor:'second'},
    del: async (name,options)=>deletes.push([name,options.ifMatch]),
  };
  assert.deepEqual(await pruneRestored({receipts:initial,client}),{pruned:[]});
  const receipts = [row(19),...initial];
  assert.deepEqual(await pruneRestored({receipts,client}),{pruned:[row(1).pathname]});
  assert.deepEqual(deletes,[[row(1).pathname,row(1).etag]]);
});

test('missing or changed versions, incomplete pagination and timeouts prevent deletions',async()=>{
  const receipts=[...initial,row(19)];
  for (const page of [
    {blobs:initial,hasMore:false},
    {blobs:[...initial,{...row(19),etag:'changed'}],hasMore:false},
    {blobs:[...initial,{...row(19),size:1}],hasMore:false},
    {blobs:[...receipts,row(1)],hasMore:false},
    {blobs:receipts,hasMore:true},
    {blobs:receipts},
  ]) {
    let deletes=0;
    const client={list:async()=>page,del:async()=>deletes++};
    await assert.rejects(pruneRestored({receipts,client}));
    assert.equal(deletes,0);
  }
  let deletes=0;
  const client={
    list:async ({cursor})=>{
      if(cursor) throw Error('timeout');
      return {blobs:receipts,hasMore:true,cursor:'pending'};
    },
    del:async()=>deletes++,
  };
  await assert.rejects(pruneRestored({receipts,client}),/timeout/);
  await assert.rejects(pruneRestored({receipts:[...receipts,row(1)],client}),/receipt/);
  assert.equal(deletes,0);
});
