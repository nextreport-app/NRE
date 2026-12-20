# Scheduled report drafts (Beta)

## Automate reporting

Open **My Clients → Automate reporting**. Each client has a dedicated workspace with its name in the URL, saved schedules and prepared drafts together. The stable client ID remains an internal routing key to distinguish clients with duplicate names. Report library and global review navigation are absent from this workspace.

### Set up once

1. Click **Set up automated report** to use the existing wizard: choose Weekly, Monthly, Daily tables or Compare; sync Meta Ads API data; choose campaigns; confirm objectives; review metrics and design.
2. The last screen is **Schedule**, not Generate. Choose the first draft date, account-local preparation time, repetition (daily, every 7/14/30 days, calendar monthly, or custom 1–31 days), reporting window (1–31 completed days, or the previous calendar month), and client recipients. Compare uses the preceding equal-length period. Confirm and save. There is no extra generated sample or report credit consumed during setup.
3. After a regular report is generated, **Automate this report** reuses its captured API-backed configuration. CSV reports offer a clearly labeled API setup path because CSV files cannot refresh themselves.
4. Each occurrence imports fresh API data and runs the saved campaign/objective/metric/design choices through the existing report engines and source verification. New campaigns are not silently added. Missing selected campaigns and verification failures stop generation for review.
5. The owner receives an email and an in-app notification linking to this same client workspace. Review the prepared draft in a new tab, confirm the frozen recipients and click **Send to client**. That click approves the exact reviewed digest and uses existing durable, idempotent delivery. The short email attaches the approved PPTX and includes browser and Google Slides links when available. There is no automatic client sending.

**Edit report & schedule** reopens saved choices. Changing cadence updates the same schedule; a conflicting existing cadence is rejected instead of silently overwriting another schedule. New setup uses one recurring and one calendar-month slot per client; legacy Daily/Fortnightly schedules remain supported. Pausing stops future preparation. Already prepared drafts keep their frozen configuration and recipients. The workspace refreshes automatically and on focus; cross-tab navigation and manual refresh controls are removed.

Setup can be saved while the scheduler is unavailable, but both the saved screen and client workspace explicitly say that preparation is waiting for the service. Saving does not enable production infrastructure. Once the worker is running, the existing catch-up policy applies. Subscription, account binding/timezone/currency, source ownership and approval checks remain in force. No schema migration is needed; new validated settings live in the existing JSON.

Legacy sample-based setup endpoints and all-client review URLs remain compatible for older drafts. New setup validates the owned, unexpired API upload session and complete reviewed wizard choices instead of requiring a generated sample.

“Email accepted” means Resend accepted the request, not that an inbox received it. Existing durable email delivery uses one immutable message key per run and provider deduplication. An ambiguous send beyond the safe retry window becomes **REVIEW**: verify Resend logs before creating another copy. Skipping cannot recall a sent message. Pausing stops future preparation; explicitly skip drafts already underway to discard them. A worker already generating may finish privately after a skip.

## Deployment and activation

The setup workflow above supersedes the legacy form instructions below; existing cadence APIs remain backward compatible.

- Apply migration `20261122000300_scheduled_report_drafts` and regenerate Prisma (normal deployment build does both).
- Keep `REPORT_SCHEDULER_ENABLED=false` until the timer is installed. Paused schedules and manual preparation work in this state. This PR does not configure production timers, Meta credentials, Resend, or send any real email.
- Install a scheduler that supports an authenticated HTTP GET **every five minutes** to `https://nextreport.net/api/cron/report-schedules`, with `Authorization: Bearer <REPORT_SCHEDULER_CRON_SECRET>` (legacy fallback: `CRON_SECRET`). Use a private scheduler secret/header configuration, never a public URL query parameter. This cadence needs an external scheduler or an appropriate hosting plan; the existing daily fallback cron is insufficient. No unsupported frequent Hobby cron is added.
- Set `REPORT_SCHEDULER_ENABLED=true`, invoke the protected endpoint and confirm a recent successful heartbeat. New wizard setups can be saved while health is stale and are labeled Waiting for service; legacy enable/resume APIs still require a heartbeat newer than 20 minutes. A saved time means preparation starts at the next worker check, not guaranteed delivery at that minute. Monitor endpoint failures and stale heartbeats externally; the UI surfaces stale health when opened.
- The worker atomically enqueues occurrences, leases preparation, and resumes existing jobs without a second report reservation. If downtime missed multiple occurrences, only the latest due occurrence is prepared. Each tick admits up to ten schedules and examines up to fifteen eligible pending runs; monitor backlog and increase worker capacity before onboarding high volume.
- Configure Resend with the verified sending domain and monitor actual account quotas. No plan upgrade is required by code, but owner notices plus client delivery both consume provider limits. Review real limits before enabling many schedules. Retain the existing email retry cron alongside this worker.
- Acceptance before activation: prepare a Weekly and Monthly Express Text draft, compare fresh source CSV/browser/PPTX, edit/reapprove, test one owner-controlled recipient and optional Drive copy, then enable one schedule and verify the timed draft/notice. No connected production Meta/Resend/database credentials were available for this development session; these live checks remain necessary.

## Follow-up scope

Other platforms, automatic Drive-folder setup and unattended client delivery are outside this workflow. Saved ad-set, metric and design choices use the same wizard options. Creative/audience-only automation is not offered.

## Daily and fortnightly acceptance

Daily fetches only yesterday’s source. Fortnightly fetches exactly the previous 14 completed dates, with no rolling chart or MTD expansion. Both use the existing day-table builder and CSV reconciliation before reserving a report credit, and the existing DAY_BREAKDOWN worker, custom template and agency branding. The approved browser report is a day-by-day table over the same dates; the scheduled report name/PPTX cover identify its cadence. Sparse API delivery dates stay sparse rather than inventing source observations. An empty/unreconciled window fails privately and does not create a zero report for delivery.

Every prepared draft consumes the normal report allowance; daily schedules can use it quickly. Existing subscription/concurrency limits apply. These cadences remain subject to the same review, approval and explicit-send process. No schedule is enabled by this release and no client email is sent by saving a schedule. Monthly budget pacing stays available in Overview and on Weekly/Monthly covers.

Latest-due recovery now searches the calendar directly instead of iterating a capped number of missed occurrences, so daily schedules recovering from more than 400 missed cycles prepare only the newest due period. Existing Weekly/Monthly schedules retain their saved times and periods; no database migration is needed because cadence/settings are stored as strings/JSON.

Before enabling either new cadence in production: prepare one Daily and one Fortnightly draft, verify account-local dates, source/PPTX/browser parity, recipients and branding, then test owner-controlled delivery. The external five-minute timer and provider acceptance gates above still apply.

The final hardening release includes an optional opt-in GitHub runner, successful-tick heartbeat validation and bounded retry of existing email intents. See [Phase 2 completion and activation](phase-two-completion.md) for exact private settings, Actions usage considerations, activation steps and the consolidated owner acceptance pass. Existing Vercel daily crons are not a substitute for that frequent scheduler.

## Scheduling navigation

- My Clients → Automate reporting resolves to the owner-scoped named client workspace. Old `/reports?tab=automation&client=…` and `/clients/[id]/schedules` links redirect there.
- The workspace contains one setup CTA, saved schedules and per-client draft review/send. There is no report-library CTA or Review & send/Schedules tab loop. The reports landing navigation has Report library and Automate reporting.
- The normal completed-report screen offers Automate this report for API imports, using the captured generation configuration. CSV reports clearly route to API setup.
- Setup follows the existing API import, campaign/objective and metrics screens, then a Schedule screen instead of generating a sample. Month-end dates use the last valid day in shorter months.
- The workspace refreshes on focus and automatically; it has no Refresh schedules or Prepare now controls. Existing preparation/retry APIs remain compatible with older workflows.

## Preparation time, recipient delivery and timezone

A saved paused schedule does not execute at its saved time. It can be tested with Prepare now. An active schedule requires a healthy recurring worker; a manually successful tick is not evidence that recurring ticks have started. Draft preparation is queued at the selected cadence/day/time and may finish later. This time is not a promised recipient email arrival time.

Draft-ready/failure notices go to the account owner's email. The form's report recipients are used only after exact-content review, approval and explicit Send approved report. Saving, preparing and approving must not automatically send a client email.

The reporting calendar uses the linked Meta ad account's `timezone_name`, not IP country, browser location, agency location or the recipient's address. Successful API sync persists that timezone on the client; preparation fetches account metadata again and rejects a mismatching timezone/currency. Manual CSV client calendars remain explicitly configured. Do not silently change an existing schedule when the account/calendar changes: edit and save it again. GA4 separately uses its property's timezone.

The UI shows a weekday and full next-preparation date. For example, on Sunday Nov 22 at 23:02 Chicago, a Monday 23:05 weekly schedule is due Monday evening, not three minutes later. Paused schedules display a fresh hypothetical next occurrence, not a stale stored date. Historical run timestamps use their saved timezone.
