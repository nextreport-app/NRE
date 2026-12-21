# Content Coach capture and reminders

Coach saves a plan and its baseline, then the owner publishes a post on Meta and
explicitly links it to that plan. Linking schedules a comparable-age capture;
it does not publish or select a post automatically. Existing running experiments
are enrolled by the next scheduler tick, with email off by default.

## What happens automatically

- The existing authenticated Hostinger scheduler checks the durable Coach queue
  every five minutes. It uses the existing encrypted Page token and the linked
  native post ID, verifies the returned owner, then requests native insights.
- Capture is attempted during the 24-hour window starting at the baseline's
  observation age. Missing metrics are never estimated or converted to zero.
- A saved usable measurement belongs to the experiment, separately from the
  rolling Social Stats cache. Later refreshes and cache cleanup do not replace
  it. A suitable manual observation can also be retained by a scheduler tick.
- Durable claims prevent simultaneous ticks from capturing the same job. A
  crashed claim expires after five minutes. Provider failures retry hourly
  within the window. A source change or stopped/completed test cannot receive
  stale evidence. Foreign native post owners are rejected.
- The notification bell shows open windows, saved results and missed windows.
  Its link opens the owning Page/platform. The feed is owner-scoped and shows
  up to 200 oldest due running tests.
- Optional email reminders go only to the verified account owner's address.
  They are off by default and can be enabled per linked test. A window reminder
  and a ready/missed reminder each have an immutable deduplication key; email
  recovery reuses the standard delivery queue/provider idempotency. An event is
  never resent just because the user toggles preferences.
- Email eligibility is rechecked before sending/retrying. Opt-out, a completed
  or stopped test, disconnected/changed source, a different owner/address or a
  blocked subscription invalidates pending reminders. No new reminder is
  prepared beyond seven days after the review became due.

## Controls and honest outcomes

The journal allows pausing automatic capture and enabling/disabling email
reminders independently. In-app reminders remain visible until review or stop.
Saved measurements show their timestamp; blocked and missed captures have clear
states. Owners can still refresh Social Stats manually.

Review remains explicit: the owner enters what changed and confirms the outcome.
A durable captured measurement is preferred over the rolling cache, including
when the token later expires. Frozen baseline and promotion checks still apply.
Missing evidence, incompatible promotion or insufficient metrics remain
inconclusive. Observational differences do not establish causal lift or revenue.
There is no automatic publishing, paid boosting, client email, or automatic final
review. This remains a beta dependent on Meta grants and metric availability.

## Operations and rollout

Apply `20261221120000_coach_capture` before deploying the application. The guarded
`hostinger-apply-coach-capture.py --commit FULL_SHA` helper checks backup freshness,
locked dependencies and migration history, permits only this pending additive
migration, and leaves the live app/timers/data unchanged. Preserve the legacy
email-counter migration history exactly as in the previous migration helpers.

Deploy after the helper reports `CONTENT COACH CAPTURE DATABASE READY`.
No new timer, secret, dependency or paid AI call is required. Automatic processing
uses the existing `REPORT_SCHEDULER_ENABLED=true` five-minute tick. Coach queue
failures are isolated from report processing and are returned as numeric
`failures` for the installed timer's existing health checks. Email retry recovery
runs before Coach collection so slow Meta requests cannot starve queued mail.

Validation uses a fresh migrated localhost PostgreSQL database and synthetic
Meta/email responses. Run `COACH_TEST_DATABASE_URL` equal to `DATABASE_URL` on a
localhost-only disposable database, then the Coach PostgreSQL suite. CI does
this after migrations. No real email, payment, AI request or customer job is
needed for tests.

## Validation for this release

- 698 API-route and related tests passed.
- 132 social/Coach/scheduler tests passed; database tests run separately.
- 11 Coach PostgreSQL cases cover duplicate ticks, immutable evidence, manual
  observation retention, opt-in reminders, provider delivery deduplication,
  opt-out cancellation, early/missed windows, rate limits, foreign objects,
  expired access and stop/reconnect races. Existing email lifecycle regression
  cases also passed on the same disposable database.
- Browser checks using the real Coach components and synthetic endpoints passed
  at 320/390/768/1440px, light/dark, including capture and email controls, saved
  measurement status, final review and account isolation. No overflow or page
  errors occurred. These do not certify a new customer's actual Meta grant.
- Additive migration applied successfully to a fresh local database; migration
  helper guard tests, production build, TypeScript and touched-file lint passed.
