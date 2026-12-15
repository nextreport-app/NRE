// Read-only migration inventory. Never print environment values, credentials or email payloads.
const fs = require('node:fs');
const { parseEnv } = require('node:util');
const { spawnSync } = require('node:child_process');
const env = parseEnv(fs.readFileSync('/opt/nextreport/control/production.hostinger.env', 'utf8'));
const url = new URL(env.DIRECT_URL);
for (const name of ['AD_PLATFORM_API_SYNC_ENABLED', 'REPORT_SCHEDULER_ENABLED', 'META_LEADS_ENABLED'])
  console.log(name + ': ' + (env[name] === 'true' ? 'enabled' : 'disabled'));
const working = spawnSync('systemctl', ['show', 'nextreport', '--property=WorkingDirectory', '--value'], { encoding: 'utf8' });
console.log('Live release: ' + (working.status === 0 ? working.stdout.trim() : 'could not check'));
console.log('Local PostgreSQL restore tools: ' + (fs.existsSync('/usr/lib/postgresql/19/bin/initdb') && fs.existsSync('/usr/lib/postgresql/19/bin/pg_ctl') ? 'available' : 'server binaries not installed'));
for (const job of ['scheduler', 'monitoring', 'cleanup', 'trials', 'digest', 'crm']) {
  const exists = fs.existsSync(`/etc/systemd/system/nextreport-${job}.timer`);
  const state = spawnSync('systemctl', ['is-enabled', `nextreport-${job}.timer`], { encoding: 'utf8' });
  console.log(`Timer ${job}: ${exists ? 'prepared' : 'missing'}; ${state.stdout.trim() === 'enabled' ? 'enabled' : 'not enabled'}`);
}
const sql = `SELECT json_build_object(
 'enabledReportSchedules', (SELECT count(*) FROM "ReportSchedule" WHERE enabled),
 'dueReportSchedules', (SELECT count(*) FROM "ReportSchedule" WHERE enabled AND "nextRunAt" <= now()),
 'unfinishedScheduledRuns', (SELECT count(*) FROM "ScheduledReportRun" WHERE status IN ('PENDING','PREPARING','GENERATING','SENDING')),
 'approvedUndeliveredRuns', (SELECT count(*) FROM "ScheduledReportRun" WHERE "approvedAt" IS NOT NULL AND "deliveredAt" IS NULL),
 'pendingEmailIntents', (SELECT count(*) FROM "EmailDelivery" WHERE status IN ('PENDING','SENDING')),
 'emailIntentsNeedingReview', (SELECT count(*) FROM "EmailDelivery" WHERE status = 'REVIEW'),
 'emailEnabledReportReminders', (SELECT count(*) FROM "ReportReminder" WHERE enabled AND "emailEnabled"),
 'budgetMonitors', (SELECT count(*) FROM "Client" WHERE "budgetMonitorEnabled"),
 'performanceMonitors', (SELECT count(*) FROM "Client" WHERE "performanceMonitorEnabled"),
 'automaticCrmSources', (SELECT count(*) FROM "CrmSource" WHERE "autoSync")
)`;
const result = spawnSync('/usr/bin/psql', ['-X', '-w', '-At', '-c', sql], {
  env: { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1), PGSSLMODE: 'require',
    PGCONNECT_TIMEOUT: '10', PGOPTIONS: '-c default_transaction_read_only=on -c statement_timeout=15000' },
  encoding: 'utf8', timeout: 20000,
});
if (result.status !== 0) {
  console.log('Database inventory failed. No credentials or diagnostic payloads displayed.');
  process.exitCode = 1;
} else {
  try { console.log(JSON.stringify(JSON.parse(result.stdout), null, 2)); }
  catch { console.log('Database inventory response could not be read.'); process.exitCode = 1; }
}
console.log('Audit only. No settings changed, jobs invoked or emails sent.');
