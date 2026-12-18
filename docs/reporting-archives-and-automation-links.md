# Preserved report copies and automatic draft links

## Behavior

A new email intent captures an immutable report version, then copies and hashes the saved PowerPoint before any provider request. The email browser link points to that preserved version. Once the approved file is ready, the capability becomes available before the provider request, so a lost acknowledgement does not make an actually emailed link fail. This is shown as **Prepared for email delivery — acceptance not recorded** until acceptance is recorded; it never completes a task on its own. Current report edits, client renames, and deletion/expiry of the original Report row do not rewrite the copy. Browser-only edits and the saved PowerPoint can differ: both saved artifacts are preserved as they were reviewed, and the composer continues to require PowerPoint review before attaching it.

Users can preserve a reviewed report without sending. That is labelled **Preserved manually**, does not assert historical delivery, and does not complete a reporting task. Provider acceptance is labelled separately and is not a guarantee of inbox delivery. Previously sent or queued emails are not retrospectively reconstructed from mutable current reports.

Optional Google Slides links remain editable external working copies; the preserved browser data and PowerPoint are the authoritative frozen artifacts.

The copy follows the existing account retention setting (7/14/30/60/90 days, capped by the account plan). Its clock starts when preserved/prepared or accepted; preparing a new send of the same version may extend expiry. The queue records its first preparation time so failed retries alone do not keep extending that deadline. Changing the setting affects newly captured policy versions. Expired/revoked capabilities stop serving immediately, while physical cleanup uses the existing daily timer and durable Blob deletion outbox. Copies are limited to 50 MB and reads stop at the limit. No new promise of permanent storage, unlimited storage, or retention of uploaded CSVs is made.

Copies use one private object per report digest and policy; repeated same-version sends reuse it. Snapshot fields and finalized file references are protected by a PostgreSQL trigger. New report writes use immutable object keys, and replacing a PowerPoint queues its old object only after the database update succeeds. Source objects with an in-progress preservation reservation remain protected from deletion. Live report file references are also excluded from outbox draining. A late duplicate generation result cannot overwrite a completed report and its unused new file is queued for cleanup.

Public `/r/a/<token>` and `/api/r/a/<token>/...` require an available, unexpired, non-revoked snapshot capability. Owner `/reports/archives/<id>` and download routes require ownership. `/api/r/owner/<id>/...` is an authenticated alias despite sharing the proxy's public prefix. Owner data, private object URLs and email recipient metadata are never placed in the public archive DTO.

Explicit automation links are one-to-one, owner/client/source/layout checked, and guarded by the routine cycle and link version. A link does not change due dates, create a new automation, approve drafts or send email. Only an accepted send may complete the frozen target cycle. The filtered inbox preserves the linked schedule ID across navigation/refetches. Paused/incompatible links are visible as such. The existing one-automation-per-client/cadence limitation remains; this change does not enable Google/TikTok scheduling.

## Rollout and rollback

Apply the pinned additive migration using `hostinger-apply-archives-and-links.py` after a fresh verified backup, before advancing main. It permits only this migration, keeps the known verified legacy email-count record, and does not invoke app jobs or restart the app. The migration adds nullable queue metadata, archive/link tables and supporting constraints/indexes; current clients, tasks, queued email bodies and schedule settings are preserved.

The old app remains compatible with the additive database while preparing the release. After the new app has created archived email intents, use a compatible release for rollback/forward repair: a pre-feature email worker cannot preserve the new archive-token/routine metadata contract or serve archived public routes. Hold/review new archived intents before any operational rollback to a pre-feature worker. Do not delete/recreate an uncertain send; provider idempotency and the 23-hour review boundary remain authoritative.

Tests use disposable localhost PostgreSQL and mocked storage/provider transports. They verify source expiry independence, snapshot SQL immutability, deduplication, expiry/revocation, owner/public boundaries, bounded storage reads, explicit target completion, re-link/cycle races, and unchanged legacy payloads. No real customer emails are sent by development checks.
