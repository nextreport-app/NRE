# Current production operations

NextReport is live at https://nextreport.net on Hostinger. The application
hosting and canonical-domain cutovers are complete. The original migration
instructions below are retained for provenance and rebuilding infrastructure;
they are not a list of outstanding cutover tasks.

Use [automatic deployment/rollback](hostinger-autodeploy.md) and
[backups/restore](hostinger-backups.md) for ongoing operations. Hostinger timers
own scheduled application work. Keep the old Vercel application/cron disabled
and the two replaced GitHub scheduler/monitoring workflows disabled. Retain
private Vercel Blob storage and database access. Signed legacy `.in` callbacks
remain intentionally supported.

Fresh backup installers include both domains' Nginx configuration and origin
certificates. Historical checksum-pinned cutover scripts retain their original
input guards; do not rerun them as an upgrade routine.

# Hostinger migration helpers

`hostinger-prepare.sh` is an operator-run initial preparation script for the existing Ubuntu VPS. It is not an application deployment and does not run in CI automatically.

It requires root, refuses an existing `/opt/nextreport`, and:
- creates a private local archive of Nginx/systemd configuration, TLS configuration when present, root crontab and timer inventory;
- downloads the latest Node 22 Linux binary from the official HTTPS distribution and verifies its SHA-256 against the official manifest;
- installs Node only into `/opt/nextreport/node`, leaving the system Node, running services, firewall and DNS unchanged.

Run a script from a reviewed commit and verify the script checksum before executing. Local configuration archives can contain secrets: keep them private and never paste their contents into chat. They are not a full server/database backup and do not replace independent backup before cutover.

After preparation, production environment export, database backup, Blob access, application build, systemd/reverse-proxy setup and pre-cutover tests are still required. Do not point DNS at an untested installation.

`hostinger-export-vercel-env.sh` is the next operator-run step after Vercel CLI login. It verifies the existing `project-nre/nre` project without creating/linking/deploying one, then exports production settings to the root-private `/opt/nextreport/control/production.env`. Existing exports are backed up before replacement. Terminal output contains presence checks, never environment values. Missing export entries require investigation: they may be unconfigured or unavailable to export (for example, sensitive settings). This step does not validate live database/Blob connectivity and does not apply settings to a running app.

`hostinger-check-env.cjs` audits an existing export read-only using Node 22 or newer. Pass its path as the first argument. Both checks reject `[SENSITIVE]` and `[REDACTED]` placeholders, even when core settings appear nonempty. Vercel sensitive production values cannot be recovered using `env pull`; recover original values from an existing private backup or the provider where available. Preserve original encryption keys before replacing credentials. Do not build or start the application with withheld placeholders. Output contains variable names only.

## Hostinger timers (prepare before activation)

`hostinger-prepare-timers.py` and its checksum-pinned sibling `hostinger-cron-runner.mjs` prepare six systemd timer/service pairs. Use `--output-dir <empty-directory>` for review, or `--install` in the prepared VPS root console to write new files. Existing targets are refused. The helper never reloads systemd or enables/starts jobs. Preparation is reversible by removing only the newly created units/runner before activation.

All calendars explicitly use UTC. Cleanup (04:00), trial lifecycle (09:00), report digest (18:30) and CRM (05:15) retain their Vercel times. Budget/performance monitoring move into the existing hourly monitoring group at minute 17, together with report reminders and alert retries; do not also install their original daily Vercel invocations. Report draft scheduling runs every five minutes. Persistent catch-up is disabled to avoid immediately replaying missed cleanup/email jobs on installation/reboot. Each oneshot service cannot overlap itself; route-level leases remain necessary across different job groups. Routes retain their existing data retention, provider fetch and email behavior.

The runner calls only `127.0.0.1:3001`, refuses redirects, uses the scheduler-specific secret where configured and logs only endpoint identifiers/status/numeric counters. Failed HTTP/application responses fail the unit; response bodies and provider error details are never printed. A completed timer is not proof that every downstream business task succeeded; inspect logs, backlogs and delivery state. It does not use shell expansion of secrets or put them in process arguments.

Before activation:
- Verify a historical report/PPTX and a new report/AI summary, reconnect encrypted provider grants and test API sync.
- Review pending scheduled runs/email intents: scheduler ticks recover previously approved delivery intents, and monitoring/trial/digest jobs can send real emails. Preparation does not send anything.
- Disable GitHub's **Report draft scheduler** and **Monitoring alerts** workflows (or their runner opt-in variables) before assigning those duties to VPS timers. Check other quality-agent workflows separately; their rotated credentials need updating if retained, and paid repair remains opt-in.
- Disable the old Vercel project's cron execution before its pause expires; preserve the project/Blob store. Do not rely on the current pause as permanent duplicate-run prevention.
- Verify environment flags/secrets, Nginx and app health; then reload systemd and activate reviewed timers individually. Enabling report scheduling also requires `REPORT_SCHEDULER_ENABLED=true` in the runtime environment and an app restart.
- Verify `systemctl list-timers` and journal results after activation. Do not declare migration complete until scheduled runs, reminders and delivery behavior have been observed.

Original cutover prerequisites (subsequently completed and audited): database restore rehearsal, recurring encrypted off-server backups, a reproducible GitHub-to-VPS deployment/rollback process, and verification of the Razorpay webhook secret. Vercel Blob remains an external dependency until deliberately migrated with URL/reference compatibility.

## Hostinger completion and handoff

- [Automatic main-branch deployment and rollback](hostinger-autodeploy.md): restricted SSH setup, GitHub secret names, schema-change guard and operator commands.
- [Encrypted backups and isolated restore checks](hostinger-backups.md): scope, recovery key handling, retention and the scheduled cleanup freshness gate.
- `hostinger-final-check.cjs`: read-only service/timer, backup proof and per-client monitoring status without credentials or private payloads.

The original preparation/exports and timer runner remain included for provenance. Runtime code, Supabase data, private Blob storage and root-owned operations have separate lifecycles. Disconnecting Vercel Git/cron does not justify deleting its Blob store. A successful timer invocation with zero eligible clients does not prove a fresh provider sync; inspect ad-account links, custom-window exclusions, snapshot errors and attempt timestamps.
