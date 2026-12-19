import { pathToFileURL } from 'node:url';

export const jobs = {
  scheduler: ['report-schedules'],
  monitoring: ['budget-monitor', 'performance-monitor', 'report-reminders', 'monitor-alert-retries'],
  cleanup: ['purge-reports'],
  trials: ['trial-reminders'],
  digest: ['report-daily-digest'],
  crm: ['crm-sync'],
};

/** Local fixed destination only. Never log response bodies, recipients or credentials. */
export async function runJob(job, { env = process.env, fetchImpl = fetch, log = console.log } = {}) {
  if (!Object.hasOwn(jobs, job)) throw Error('Unknown NextReport timer job.');
  if (job === 'scheduler' && env.REPORT_SCHEDULER_ENABLED !== 'true')
    throw Error('Report scheduling remains disabled in application settings.');
  const secret = (job === 'scheduler'
    ? env.REPORT_SCHEDULER_CRON_SECRET || env.CRON_SECRET
    : env.CRON_SECRET)?.trim();
  if (!secret) throw Error('Required timer credential is missing.');
  let failed = false;
  for (const endpoint of jobs[job]) {
    try {
      const response = await fetchImpl(`http://127.0.0.1:3001/api/cron/${endpoint}`, {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(330000),
        headers: { Authorization: `Bearer ${secret}`, Host: 'nextreport.net', 'X-Forwarded-Proto': 'https' },
      });
      if (!response.ok) throw Error('HTTP failure');
      const body = await response.json();
      if (!body || typeof body !== 'object' || Array.isArray(body) || body.ok === false)
        throw Error('Invalid response');
      const counters = {};
      for (const key of ['checked', 'failed', 'failures', 'skipped', 'remaining', 'accepted', 'sent', 'alreadySent', 'synced', 'enqueued', 'processed', 'deletedBlobs'])
        if (Number.isSafeInteger(body[key]) && body[key] >= 0) counters[key] = body[key];
      log(JSON.stringify({ endpoint, status: 'completed', ...counters }));
      if ((body.failed || 0) > 0 || (body.failures || 0) > 0) failed = true;
    } catch {
      failed = true;
      log(JSON.stringify({ endpoint, status: 'failed; inspect private app logs' }));
    }
  }
  if (failed) throw Error('NextReport timer needs attention. No response bodies were logged.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  runJob(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1; });
