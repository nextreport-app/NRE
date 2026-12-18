# Reporting workflow audit — 18 December 2026

User scope update: PDF export is deferred and excluded from the approved implementation work.

Scope: read-only review of current repository workflows after Reporting Desk deployment (`792f80c1`). This is not an authenticated production acceptance test, a provider-permission verification, or a claim that one workflow suits every agency. No live settings, jobs, messages or reports were changed.

## Existing coverage

- Meta Ads CSV/API import, campaign/objective/metric selection, date comparisons, currency/timezone handling, verification/reconciliation and async generation/recovery.
- Weekly/monthly/comparison/daily reporting; separate Meta audience/creative content workflows also exist. The deferred legacy CREATIVE enum must not be confused with the newer standalone creative selection.
- Branding, client/account design defaults, agency templates, editable report copy and browser sections, PPTX, browser links and Drive/Slides exports.
- Saved automation settings, frozen run settings, draft verification, approval digests, queued scheduled email delivery and retry safeguards.
- Reporting Desk tasks, local due dates, external-send acknowledgement, scoped email completion, recent history and guarded manual Undo.
- Separate GA4/Search Console presentation reports have live generation code. Their existence does not mean Google Ads/TikTok Ads reporting or a combined cross-channel report is enabled.
- Report-link disabling/resetting already exists. Do not rebuild revocation as a supposed missing feature.

## Findings and proposed order

| Priority | Finding supported by code | Proposed result |
| --- | --- | --- |
| First | Desk setup offers GOOGLE/TIKTOK and legacy report types not enabled in the ads wizard. Desk automatic-draft association compares schedule cadence to report type; those concepts differ for custom intervals, daily tables and comparison layouts. | One shared availability policy and explicit task-to-automation association; Prepare report opens the exact supported source/type/settings. |
| First | One-off wizard Email is a mailto share action. The server one-off send endpoint is separate, single-recipient/link-oriented; scheduled delivery queues and attaches PPTX. Platform sender and reply-to are fixed to NextReport, including queued sends. | One consistent Review & send workflow: saved client recipients, appropriate CC/BCC where needed, personal note, file/link choice, agency reply-to and idempotent retry. External mail/WhatsApp shares remain explicitly acknowledged, never inferred sent. |
| First | Completion records provider acceptance. No report delivery/bounce webhook or opened/viewed reporting flow was found in the active routes. | Separate queued/accepted/delivered/bounced states and visible delivery failures. Optional privacy-conscious view/acknowledgement signal; never equate email opens with reliable proof of reading. |
| Next | ReportReminder is keyed by clientId; ReportSchedule is unique by clientId/cadence. | Multiple named routines per client, with independent source/type/coverage/due cycle/recipients/preparation association, e.g. weekly Meta update and monthly overall report. |
| Next | Report retention defaults to 7 days; selectable windows are 7/14/30/60/90, with plan caps. Cleanup deletes report rows and files. Completion history is not a persistent report archive. | Explicit finalized-report archive, durable sent revisions and clear retention/expiry controls; longer retention according to storage/plan policy, rather than silently retaining all source data forever. |
| Next | Browser-only edits explicitly do not update a downloaded PPTX or an existing Google Slides copy. No complete user-facing report revision history was found. | Clearly named deliverable revisions; record what was approved/sent and when; preserve past sent versions. Keep intentional browser-only editing explicit. |
| Next | pdfPath exists, but no functioning dedicated PDF generation/download flow was found in current reporting routes. | Reliable PDF export from the reviewed report, consistent with its branding/sections and shareable via the same send workflow. |
| Expansion | Ads wizard launch scope enables META only; Google/TikTok implementations remain gated. GA4/Search Console reports are separate. | Test and enable existing Google/TikTok engines where supported, then offer a coherent multi-source client report. Do not simply sum incompatible reach, attributed conversions or different currencies. |
| Expansion | Client/report ownership is attached to one user. No agency membership, assignment or role-based reviewer model was found. Owner approval exists, but is not a team review workflow. | Agency members, task assignees, preparer/reviewer roles, permissions and hand-off notifications. |
| Expansion | AI summaries, editable insights and section notes exist; no dedicated recurring work-completed / client-input-needed / next-period action log was found. | Reusable client-facing work summary and action plan, linked to reporting periods and carried forward as appropriate. |

## Other additions, driven by customer demand

A client portal with comments/approval, optional password/expiry controls on sensitive shared reports, target-vs-actual KPI scorecards, CRM-qualified revenue reporting, optional hands-off sending after explicit opt-in, and localized report copy. These are not all prerequisites for serving a solo Meta specialist. Budget pacing, CRM and decision tools already exist elsewhere; reporting integration should reuse them rather than duplicate them.

## Evidence locations

- `src/lib/meta-launch-scope.ts`, `src/components/report-reminder-settings.tsx`, `src/components/reporting-desk.tsx`.
- `prisma/schema.prisma`: User, Client, ReportReminder, ReportSchedule, ScheduledReportRun, Report.
- `src/components/report-upload-wizard/ui/wizard-generate-success-panel.tsx`, `src/app/api/reports/[id]/send-email/route.ts`, `src/lib/email.ts`, `src/lib/email-delivery.ts`.
- `src/lib/report-retention.ts`, `src/components/report-share-review.tsx`, `src/app/api/clients/[id]/reports/[reportId]/route.ts`.
- `src/app/api/clients/[id]/performance-report/route.ts`, `src/app/api/reports/[id]/share-link/route.ts`.

## Acceptance still needed

An ordinary external customer's provider connection, CSV and API generation, review/export, scheduled draft approval, accepted send and real inbox receipt, external-send marking, Undo, timezone rollover and failures/retries should be checked with controlled accounts. Existing automated tests are strong evidence for the tested logic, not proof of all provider permissions, live delivery or every account configuration.

Recommendation: strengthen availability/routine integration and unified client delivery first, then multi-routine tasks and durable report history/PDF. Expand sources and agency teamwork as separate larger workstreams. Do not claim 100% coverage or enable hidden engines solely to make a feature checklist appear complete.
