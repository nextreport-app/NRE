# Reporting Desk

`/reports` opens **To send**. `/reports?tab=library` opens the completed-report library. Older library links with client/search/date filters continue to open the library; use `tab=todo` to select a client in the task queue. Existing scheduled-draft and automation links remain supported.

Each client has one primary reporting routine, reusing `ReportReminder`. Routines specify report source/type, client timezone, first due date and either an interval (including 7/14/30/custom days), a calendar month, a fixed monthly day, or a one-time task. No routine is created or enabled just by visiting the page. Existing notification opt-ins and cadence remain intact.

Confirmed NextReport email acceptance completes only the matching source/type. Generating, previewing, downloading and copying links do not complete a task. Scheduled sends retain their existing approval and delivery safeguards. External sends use explicit confirmation and an actual sent date. Interval routines restart from that date; fixed monthly routines keep their calendar day. A report cannot complete multiple cycles when resent.

Recent activity records manual and email completions. Manual marks can be undone for 24 hours while no newer completion/settings change exists. Undo rotates the task token and conditionally restores the generic last-sent timestamp, preserving any later send. Accepted emails cannot be undone. History starts with this release; older generic last-sent timestamps are not treated as proof that a particular report type was delivered.

Task cards paginate at 30 clients; recent activity shows the latest 30 entries. Report matching uses one parameterized owner-scoped lateral query, not one lookup per client. All action ownership is checked on the server. The library and automation features remain available separately from task tracking.

## Hostinger rollout

The additive `20261218090000_reporting_desk` migration must be applied **before** the feature revision reaches main. The automatic deployment gate intentionally does not apply schema changes.

1. Publish the tested revision on a feature branch, without a PR or deployment.
2. In the root console, run a fresh backup and its restore/freshness gate. Run the checksum-verified `scripts/deploy/hostinger-apply-reporting-desk.py --commit FULL_SHA` from that revision.
3. The helper locks deployment, verifies the active release and unchanged dependencies, checks migration history, and permits only this migration to be pending. It reuses the current release's locked Prisma dependencies. It does not restart the app, invoke jobs, or send emails. Existing rows/dates are preserved; legacy monthly routines default to monthly Meta reports and can be edited afterward.
4. Once the helper reports database readiness, advance main to the tested revision. The normal Hostinger workflow builds, activates and health-checks it.

Rollback to the prior app revision leaves the additive table/columns in place. Do not drop the history table or reverse schema changes as part of an app rollback.

The Hostinger database may contain the historical manual migration record `20260808150000_add_report_emails_sent`, absent from Git history. The helper preserves that entry and accepts it only if `Report.emailsSent` is integer, non-null, default zero, and the later canonical `20261027131000_report_email_count_guard` migration is already applied with the exact repository checksum. This does not run or resolve the old migration, rewrite its ledger entry, or permit other unknown migrations.

## Final workflow review

Search retains the selected client and task-status view. Counts describe the
searched client/routine scope, and opening a ready report preserves that queue
in its return link. Manual-send activity links return to the same client.
Unknown status filters safely fall back to All routines.

The ready-report query matches both legacy DAILY and DAY_BREAKDOWN records to
either daily routine representation, consistently with send-completion matching.
Completion, undo, email idempotency, approval and ownership safeguards remain in
place. These fixes require no schema migration and do not enable outgoing jobs.
