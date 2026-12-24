# Report scheduler on Hostinger

The production scheduler uses the Hostinger systemd timer. Keep the retired Vercel scheduler and the optional GitHub Actions runner disabled to avoid competing workers. See [How to ship a change](HOW_TO_SHIP_A_CHANGE.md).

## Before activation

1. Verify the deployed revision, database readiness, provider grants, quota and approved delivery backlog. A scheduler tick can consume credits, process existing delivery intents and trigger Compass or Content Coach work. Do not use a production tick as a harmless connectivity test.
2. Confirm the app and timer runner use the same protected Hostinger environment. The scheduler requires `REPORT_SCHEDULER_ENABLED=true` and uses `REPORT_SCHEDULER_CRON_SECRET`, with `CRON_SECRET` as a compatibility fallback. Keep secrets private.
3. Check the actual installed units against [the timer definitions](../scripts/deploy/hostinger-prepare-timers.py) and [the local runner](../scripts/deploy/hostinger-cron-runner.mjs). Preparing files does not activate the timer. Any switch in production scheduler ownership or activation requires an authorized operator and review of due work.

## Verify delivery

- Inspect `nextreport-scheduler.timer` and the last result of `nextreport-scheduler.service`. The configured interval is five minutes UTC. The runner calls the app locally.
- Verify at least two successive ticks and inspect failure counters, outstanding work and the delivery queue. [Scheduler health](../src/lib/report-schedules/health.ts) requires enabled configuration plus a heartbeat less than 20 minutes old. A fresh heartbeat alone cannot confirm each draft or delivery.
- For an approved isolated test, enable a single disposable schedule, confirm one draft for the expected completed period, review and approve it, and explicitly send only to an authorized test inbox. Check arrival, links, attachment, reply-to and the next due time. Disable the test schedule afterward.
- A saved schedule prepares drafts. Client delivery requires review and explicit send. An existing approved send may be retried automatically.

For failures, inspect private service logs, timer state, runner configuration, app readiness and queue outcomes. Keep credentials, recipients, private URLs and provider responses out of shared logs. Record sanitized timestamps, counts and outcomes for the release checklist.
