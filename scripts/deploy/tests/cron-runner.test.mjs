import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJob } from '../hostinger-cron-runner.mjs';
const env = { CRON_SECRET: 'synthetic-cron-secret', REPORT_SCHEDULER_CRON_SECRET: 'synthetic-scheduler-secret', REPORT_SCHEDULER_ENABLED: 'true' };
test('unknown jobs and disabled scheduler make no requests', async () => {
 const fetchImpl = () => { throw Error('must not call'); };
 await assert.rejects(runJob('../secret', {env, fetchImpl}), /Unknown/);
 await assert.rejects(runJob('scheduler', {env: {...env, REPORT_SCHEDULER_ENABLED:'false'}, fetchImpl}), /disabled/);
});
test('scheduler targets loopback without redirects using dedicated secret; logs counters only', async () => {
 const logs=[];
 await runJob('scheduler', {env, log: x=>logs.push(x), fetchImpl: async (url, options)=>{
  assert.equal(url,'http://127.0.0.1:3001/api/cron/report-schedules');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer synthetic-scheduler-secret');
  return {ok:true,json:async()=>({ok:true,enqueued:2,processed:1,remaining:1,recipients:['private@example.test'], secret:'private-payload'})};
 }});
 assert.deepEqual(JSON.parse(logs[0]),{endpoint:'report-schedules',status:'completed',enqueued:2,processed:1,remaining:1});
});
test('monitoring continues after failure, reports failure, and suppresses error details', async () => {
 const logs=[]; let calls=0;
 await assert.rejects(runJob('monitoring',{env,log:x=>logs.push(x),fetchImpl:async()=>{
  calls++; if(calls===1) throw Error('synthetic-cron-secret private-payload');
  return {ok:true,json:async()=>({checked:1,failed:0})};
 }}), /needs attention/);
 assert.equal(calls,4); assert.equal(logs.length,4);
 assert.ok(!logs.join('').includes('synthetic-cron-secret'));
 assert.ok(!logs.join('').includes('private-payload'));
});
test('HTTP failures and application failures are unsuccessful', async () => {
 for(const response of [{ok:false},{ok:true,json:async()=>({ok:false})},{ok:true,json:async()=>({failed:1})}])
  await assert.rejects(runJob('crm',{env,log:()=>{},fetchImpl:async()=>response}),/needs attention/);
});
