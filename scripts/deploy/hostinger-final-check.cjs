// Safe operational summary: no provider tokens, environment values or email payloads.
const fs = require('node:fs');
const { parseEnv } = require('node:util');
const { spawnSync } = require('node:child_process');
function command(args) {
  const r = spawnSync('systemctl',args,{encoding:'utf8'});
  return r.status === 0 ? r.stdout.trim() : 'not active / not yet successful';
}
const e = parseEnv(fs.readFileSync('/opt/nextreport/control/production.hostinger.env','utf8'));
console.log('Live release: ' + command(['show','nextreport','--property=WorkingDirectory','--value']));
console.log('Web service: ' + command(['is-active','nextreport']));
for (const job of ['scheduler','monitoring','cleanup','trials','digest','crm','backup']) {
  console.log(job + ': timer=' + command(['is-enabled',`nextreport-${job}.timer`]) + '; ' + command(['show',`nextreport-${job}.service`,'--property=Result','--property=ExecMainStatus','--property=ExecMainStartTimestamp']).replaceAll('\n','; '));
}
try {
  const b = JSON.parse(fs.readFileSync('/var/lib/nextreport-backup/status.json','utf8'));
  console.log('Backup: ' + JSON.stringify({createdAt:b.createdAt,offServerVerified:b.offServerVerified,restoreVerified:b.restoreVerified}));
} catch {console.log('Backup verification status unavailable.');}
console.log('Temporary recovery key transfer copy: ' + (fs.existsSync('/home/nextreport-transfer/nextreport-backup-recovery.key') ? 'still present; remove after securing downloaded copy' : 'removed'));
const u = new URL(e.DIRECT_URL);
const sql = `SELECT json_build_object('lastSchedulerTick',(SELECT "checkedAt" FROM "ReportSchedulerState" WHERE id='main'),'clients',
 (SELECT coalesce(json_agg(json_build_object('client',"accountName",'adAccountLinked',"metaAdAccountId" IS NOT NULL,
 'budgetEnabled',"budgetMonitorEnabled",'budgetAttempt',"budgetMonitorLastAttemptAt",'budgetError',"budgetMonitorSnapshot"::jsonb->>'error',
 'performanceEnabled',"performanceMonitorEnabled",'performanceAttempt',"performanceMonitorLastAttemptAt",'performanceError',"performanceMonitorSnapshot"::jsonb->>'error',
 'customPerformanceWindow',"performanceCustomStart" IS NOT NULL)), '[]'::json) FROM "Client" WHERE "budgetMonitorEnabled" OR "performanceMonitorEnabled"))`;
const r = spawnSync('/usr/bin/psql',['-X','-w','-At','-c',sql],{
 env:{...process.env,PGHOST:u.hostname,PGPORT:u.port||'5432',PGUSER:decodeURIComponent(u.username),PGPASSWORD:decodeURIComponent(u.password),PGDATABASE:u.pathname.slice(1),PGSSLMODE:'require',PGCONNECT_TIMEOUT:'10',PGOPTIONS:'-c default_transaction_read_only=on'},encoding:'utf8',timeout:20000
});
if (r.status === 0) {
 try {
  const data=JSON.parse(r.stdout);console.log('Last scheduler tick: '+data.lastSchedulerTick);
  for (const row of data.clients) {
   for(const field of ['budgetError','performanceError']) row[field]=row[field] ? /^Reconnect Meta Ads/i.test(row[field]) ? 'reconnect required' : 'check error; inspect privately' : null;
   console.log(JSON.stringify(row));
  }
 } catch {console.log('Database status response could not be read.');}
} else console.log('Database status query failed; no credentials displayed.');
console.log('Read-only check complete. No jobs invoked or settings changed.');
