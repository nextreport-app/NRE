# Reporting workflow expansion

Approved scope: workflow consistency, unified client delivery, delivery events, multiple client routines, durable report archives/revisions, cross-channel reporting, team hand-offs and structured work summaries. **PDF export is explicitly deferred by the owner.** Do not implement PDF as part of this plan.

## First deployable stage: preparation and client delivery

- One shared policy for sources/report types offered by the Reporting Desk. Retain existing records; unsupported new configurations are rejected, not silently coerced.
- Prepare the chosen Meta report layout, including standalone creative/audience workflows, from a fresh import. Separate website report links keep the selected client. Resumed generated reports keep their saved configuration.
- Match automatic drafts by their configured report layout, independently of preparation frequency. Ambiguous matches open the client draft queue rather than silently choosing one automation.
- Provide Review & send on one-off saved report previews, the report library and the wizard result. Scheduled approvals remain on their existing verified draft path.
- Support To/CC/BCC (five recipients total), a personal message and optional PPTX attachment in the one-off composer. Scheduled sends keep their approved recipient settings and now use the shared branded report-email template. Prefill last accepted manual recipients or unambiguous matching saved-automation recipients; these are suggestions to review, not a new editable client-contact database.
- Replies use the verified owner's email for one-off sends. Newly queued scheduled sends freeze the verified owner's reply-to when available. Existing queued payloads remain immutable and keep their prior reply-to behavior.
- Use a durable, owner-scoped email intent tied to the reviewed report digest. Reuse the same provider key on retries; recover pending settings after refresh; prevent another send while a prior attempt remains pending/uncertain. Only queued PENDING emails can be cancelled.
- Completion follows provider acceptance and exact source/report-type matching. Opening an email app, downloading or copying a link never records completion. Show acceptance separately from inbox delivery.
- Keep browser-only edits explicit: review the saved PowerPoint before attaching it. Full sent-revision preservation belongs to the next stage.
- Manual-email retries use the existing monitoring retry timer. No schema migration or new provider secret is needed for this stage. No real customer emails are sent by development tests.

## Second stage: independent named routines (migration required before deployment)

- Preserve the original routine and every original completion unchanged. Additional routines use additive tables, with up to 20 named routines per client.
- Each routine has its own report source/layout, timezone, cadence, due date, pause state, cycle token and completion history. Group and paginate by routine, not just by client. Existing reminder emails and automatic draft schedules remain on their original paths.
- Preparing an additional Meta routine opens its selected layout without replacing the original routine. An explicitly selected routine in Review & send is frozen into the email intent with its cycle token. Acceptance completes only that task. Other tasks, including the original routine, remain open. A changed or paused queued routine cancels before a fresh provider attempt; ambiguous prior attempts still require verification.
- Manual sent-date completion and 24-hour Undo apply independently, with ownership checks, compare-and-set updates, immutable evidence keys and serialized per-client mutations. A newer send/settings change prevents unsafe Undo. Saving unchanged settings preserves the cycle token.
- Keep extra routine notification emails and automatic-draft association explicit as remaining work; there is no new background send or automatic client email behavior in this migration.
- Use `scripts/deploy/hostinger-apply-additional-routines.py` against a pinned tested branch revision before advancing main. It permits only the intended additive migration, checks the backup/restore gate, preserves the verified legacy email-count migration record, and never restarts the app or invokes report/email jobs.

## Third stage: saved client email defaults (migration required before deployment)

- Store one private, owner-scoped delivery profile per client: separate To/CC/BCC groups, a reusable note, and the default PowerPoint attachment choice. Maximum five recipients total; normalize and deduplicate without merging BCC into CC or To.
- Edit from client settings or the Reporting Desk. Load lazily, require the saved version for changes, serialize concurrent writes, and recover a repeated successful save without rotating its version.
- New one-off email composers prefer the saved client profile over old recipient suggestions. An intentionally empty profile starts blank instead of reviving addresses from older emails. Existing clients without a profile retain their existing suggestions.
- Pending/uncertain email intents keep their exact saved settings, even when the client profile changes. Profile changes do not mutate schedules, draft snapshots or approvals. Scheduled recipient/message editing with reapproval remains separate work.
- Review stays explicit. Editing any email recipient, subject, note, attachment or routine selection clears the review checkbox. Saved defaults never send an email or complete a reporting task.
- Apply only `20261219110000_client_delivery_profiles` with the pinned `scripts/deploy/hostinger-apply-delivery-profiles.py` before advancing main. Original task/schedule/email tables remain unchanged; deletion of the owned client cascades its profile.

## Fourth stage: preserved copies and explicit draft links (migration required before deployment)

- New manual and scheduled client email intents preserve the reviewed browser payload and a private immutable PowerPoint before the provider is contacted. New email links point to the preserved copy; existing queued payloads remain byte-for-byte unchanged and are not backfilled from potentially edited reports.
- Manual preservation is also available from Review & send. It preserves the currently reviewed version without sending or completing a task. A manually saved copy is labelled separately from prepared deliveries and provider-accepted evidence. Approved prepared links work before the provider acknowledgement; this does not claim a send or complete a task.
- Reuse one stored copy per report digest and retention policy for resends. Freeze client identity, currency, timezone, report type, period, published metrics/narrative, filename and file checksum. PostgreSQL prevents content rewrites after creation/preparation. Report-file writes use fresh private keys; replaces/deletes use the durable deletion outbox, which protects source objects during preservation.
- Retain copies for the account's existing 7/14/30/60/90-day policy, capped by plan and counted from preservation/provider acceptance. Expiry is enforced on every read; daily cleanup removes expired/abandoned objects. Resends may extend the same version's expiry. No permanent storage or raw-upload retention is implied. PowerPoint preservation is capped at 50 MB with bounded streaming reads.
- Public links use separate random capabilities, expire with the copy, and can be disabled/restored by the owner. Owner previews/downloads remain authenticated even under the share-download alias. Public download/branding endpoints enforce the active, non-revoked copy; client deletion queues preserved file cleanup.
- Each routine may explicitly link to one matching owned Meta automation; each automation can link to only one routine. Existing sending dates and draft preparation calendars remain independent. Review/approval remain mandatory. The desk opens the linked automation's filtered draft inbox, rather than inferring a relationship from similar report layouts.
- Freeze the linked routine key, link version and cycle token into new scheduled email intents. Acceptance completes only that frozen, still-current target. Relinking, changing scope/cycle or pausing the task cannot accidentally advance another task. Legacy queued emails retain their old primary-task behavior only when no explicit link supersedes it. New unlinked automation emails do not complete an arbitrary matching task.
- Rollout: apply only `20261219130000_archives_and_routine_links` using the pinned `scripts/deploy/hostinger-apply-archives-and-links.py` before advancing main. See `docs/reporting-archives-and-automation-links.md` for operational/rollback boundaries.

## Remaining stages

1. Additional-routine notification emails, editable scheduled delivery preferences/messages with reapproval when changed, and task assignment foundations. Multiple task cycles, saved client email defaults, and explicit routine/automation association are implemented in the stages above.
2. Any longer-term archive/storage plan extensions beyond the preserved-copy policy above. Earlier sends are not reconstructed from edited current files; no raw source-file archive or permanent retention is provided.
3. Authenticated delivery-event ingestion and per-recipient accepted/delivered/bounced visibility. Requires provider webhook configuration and a verified signing secret. Preserve the immutable retry payload and distinguish event state from queue state, so a delivered record can never become eligible to resend.
4. Validate and enable existing Google/TikTok implementations where available, then introduce an evidence-aware combined client report. External-provider approvals and real-account acceptance tests are prerequisites; do not combine incompatible attribution, currency or unique reach as if comparable.
5. Agency memberships, roles, preparer/reviewer hand-offs, permissions and notifications, with isolation and migration tests. Current owner approval is not team collaboration.
6. Structured period-bound work completed, explanation, next actions and client-input-needed sections, reusing existing editable insights and decision evidence rather than inventing outcomes.

A client portal and optional hands-off delivery remain demand-led extensions. Completing the first stage must not be described as completing this entire roadmap.
