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

## Remaining stages

1. Multiple named reporting routines per client, explicit routine/automation association, client recipient profiles, editable scheduled delivery preferences/messages with reapproval when changed, and task assignment foundations. This requires an additive data migration preserving current routines/history.
2. Durable finalized-report archive and immutable approved/sent revisions, clear source/period/export identity, retention/expiry controls and migration of existing report references. Storage cost/plan behavior must be explicit; do not retain all uploaded source files indefinitely by default.
3. Authenticated delivery-event ingestion and per-recipient accepted/delivered/bounced visibility. Requires provider webhook configuration and a verified signing secret. Preserve the immutable retry payload and distinguish event state from queue state, so a delivered record can never become eligible to resend.
4. Validate and enable existing Google/TikTok implementations where available, then introduce an evidence-aware combined client report. External-provider approvals and real-account acceptance tests are prerequisites; do not combine incompatible attribution, currency or unique reach as if comparable.
5. Agency memberships, roles, preparer/reviewer hand-offs, permissions and notifications, with isolation and migration tests. Current owner approval is not team collaboration.
6. Structured period-bound work completed, explanation, next actions and client-input-needed sections, reusing existing editable insights and decision evidence rather than inventing outcomes.

A client portal and optional hands-off delivery remain demand-led extensions. Completing the first stage must not be described as completing this entire roadmap.
