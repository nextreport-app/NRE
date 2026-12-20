# Managed template conversion

## What this release provides

A real managed service workflow: customers upload their original PPTX, staff receive
it in a protected queue, perform conversion offline, upload a mapped template, review
sample reports and explicitly publish it. Only published output becomes selectable
in a client's existing Report design control. It is not automatic deck mapping.

The communicated estimate is usually **3 business days after requirements are
confirmed**, per the product owner's choice. Complex work may take longer. Staff set
a specific estimated completion date on each request and use the customer message to
confirm scope, explain revisions or decline an unsupported design. This is an estimate,
not a guaranteed deadline that starts merely when a file is uploaded.

## Customer journey

1. Account → Custom report templates: upload a PPTX under 4 MB, name it and choose
   a particular client or “Reusable across my clients.” Add preservation requirements.
2. The private original is stored as a conversion request; it cannot generate reports.
3. Track Submitted → Being converted → Quality review → Ready to use. If staff need
   information, update the requirements in the request card and resubmit.
4. On publication, the status updates in the app and the server attempts a readiness
   email through the existing Resend configuration. If email is not configured/fails,
   the status remains authoritative and staff see an email-failure notice.
5. Download the generated sample, then open that client's Report design settings and
   select the new design. Nothing automatically replaces an existing client design.
6. Use different templates for different clients, or the same design for several.
   New revisions are separate requests/assets; existing reports keep their immutable
   template reference. The target client on the request is guidance, not automatic
   activation or a restriction on reuse by the same owner.

## Staff journey

Staff must have an email in the existing ADMIN_EMAILS allowlist. The queue is at
`/admin/templates`, linked from Account and Admin Support. It shows the oldest 200
active requests first; a toggle shows the most recently updated closed requests.

1. Review the source and requirements. Treat source decks as untrusted attachments;
   inspect in a protected Office environment with external content disabled. Source
   validation rejects macro/OLE payloads; standard embedded XLSX chart data is allowed
   after ZIP-budget/active-content checks. Do not use confidential sample client data
   beyond the submitted requirements.
2. Confirm feasibility, layout changes and the estimate with the customer using the
   request message. Set In progress and an estimated completion date. Use Need more
   information where necessary; decline with a clear reason if the design cannot be
   adapted faithfully enough.
3. Download a supported dark/light base from the existing starter endpoint and adapt
   the original design offline to the renderer contract. Map the cover, campaign,
   ad-set, metric/table, chart and narrative regions. This engineering/PowerPoint work
   remains a staff responsibility; there is no automatic arbitrary-coordinate mapping
   editor in this release. The current renderer's generated layouts impose limits:
   negotiate changes rather than promise pixel-identical reproduction of every deck.
4. Upload the converted PPTX with its matching base variant. Existing strict template
   validation checks slide structure, placeholder text, geometry and active content;
   normalization and real sample rendering run before it is staged.
5. The mapped asset remains STAFF_REVIEW and is hidden from the normal owner library,
   self-approval route, download route and client picker. An original source file can
   never be chosen as a report design. Re-uploading a staged conversion replaces its
   unapproved asset and invalidates the old review version.
6. Download the weekly sample and on-demand monthly, daily, comparison and stress QA
   samples. These use synthetic multi-objective data with ad sets; stress samples add
   many long campaign names. Inspect cover, campaign/ad-set slides, tables/numbers,
   charts, AI text wrapping, monthly overview, abbreviation/units and overflow. Open
   the samples in PowerPoint and convert them to Slides for visual review. Synthetic
   rendering does not automatically prove pixel fit or Slides fidelity.
7. Complete every review checkbox and record the exact samples, numeric reconciliation
   and visual checks in Review evidence. Approval records reviewer email, evidence and
   checks against the latest request version. Publication transitions the matching
   owner's asset to READY with approval, then marks the request Approved in one
   transaction. Stale/deleted files or concurrent edits fail closed.
8. The owner is notified and can select the design per client. Publication does not
   impersonate the customer or change their saved client design.

## Limits and operations

- First release targets Meta Ads PPTX and Google Slides reports. Browser reports keep
  their responsive layout. GA4/other platform template conversion is not advertised.
- Private original + private converted deck + private sample; routes check owner/staff
  authorization and return no raw storage URLs in list responses.
- Submission needs an active verified account, enforces selected-client ownership,
  a request/body size limit and rate limit. A serialized 200-request-per-owner ceiling
  covers managed templates/versions across a 100-client plan. This does not replace
  the client plan cap or impose extra client slots for each template.
- Existing self-service base restyling remains an Advanced option with its previous
  capacity rules. Its approval cannot publish STAFF_REVIEW managed assets.
- A new additive migration creates TemplateConversionRequest. No production migration,
  source submission, review action, Blob write or email was executed during development.
- Staff must monitor the queue and provide the manual conversion service. This code
  does not itself supply staffing, automatic layout conversion, guaranteed delivery
  or a guaranteed three-day SLA. Retention/cleanup for historical original requests
  follows operational handling; do not promise automatic source deletion. Failed
  uploads/replaced staged assets use the existing blob-deletion outbox.

## Validation

Unit/API tests cover arbitrary-source admission versus mapped validation, private
storage, foreign-client ownership rejection, staff-only actions, version conflicts,
review checklist/evidence, approval gating and transaction-scoped owner binding.
Existing template renderer/selection tests remain in force. Weekly/monthly/daily/
comparison/stress samples render with populated metrics and no unresolved placeholders.
Desktop/mobile fixtures exercise submission, estimate update, staging, checklist,
publication and the correct target-client assignment link. Network/storage/email
boundaries are mocked; live Google Slides and actual manual conversion of customer
files require the staff QA process above.


## Submission receipts and Account UI

New submissions atomically queue two emails: a receipt to the verified account email and a staff alert to TEMPLATE_NOTIFY_EMAILS (or existing support notification recipients). Both attach the original uploaded PPTX. Queue payloads retain only a request reference; the sender checks ownership, reads the private source and uses the original filename. Attachments are not duplicated into the database or exposed through public blob URLs. Email delivery uses the existing provider idempotency keys and retry queue; the monitoring retry cron includes TEMPLATE_RECEIPT and TEMPLATE_TEAM. A failed send leaves the submission saved and the receipt visibly queued. RESEND_API_KEY and the configured recipient inbox routing must work in deployment. Old submissions are not automatically emailed retroactively.

Customers see Dark and Light as built-in choices in Client settings, plus the managed upload flow for their own template. The self-service NextReport-base editor is removed from Account. Staff retains download access to the uploaded original for conversion; the customer card keeps the reviewed sample and client-selection actions. No branding remains the new-account default; existing saved branding preferences are preserved. Other platform connections and report notifications are visible sections, with optional setup help still available inside notifications.


## Submission history, email links and staff access

Account shows the latest submission by default; earlier submissions remain in expandable history. Opening a receipt selects that exact owned submission, including an older one, and a fresh upload becomes the featured submission. This presentation does not delete or supersede other requests, which may represent different clients/designs. Staff retains the complete review queue.

Receipts now have structured details, next steps and a button to the correct submission. Internal UUIDs remain in storage and authenticated links but are no longer displayed as a Request field in email. Client-specific receipts name the client when available. The original PPTX attachments and immutable delivery intents are unchanged; already queued/sent emails are not rewritten.

Staff notifications open /admin/templates?request=<id>. That route and its APIs require an approved owner identity or an email in ADMIN_EMAILS, plus verified ownership of that email. Receiving TEMPLATE_NOTIFY_EMAILS/support notifications does not grant staff access. A logged-out reviewer is sent to login with the intended request preserved. An ordinary account gets a clear staff-access explanation and a switch-account action. Notification recipients are never promoted automatically. The separately approved owner identity is configured in src/lib/admin-accounts.ts; additional staff remain configured through ADMIN_EMAILS.

A separately observed review-page crash was caused by the shared GoogleAnalytics effect calling a missing/non-callable window.gtag. The consent bootstrap and runtime client now tolerate missing, invalid, read-only or throwing vendor globals. This keeps optional analytics from breaking private workspaces. Consent remains denied on private routes; no private page-view events or tag-loader requests are introduced. Browser checks reproduce the old crash and verify that both public and private pages remain usable after the fix.


## Owner admin sign-in

The owner explicitly authorized nextreport.net@gmail.com as the permanent admin identity. It is configured in src/lib/admin-accounts.ts, independent of notification inbox forwarding. After deployment, open /admin/login and use Continue with Google for that account. Existing Google authentication creates its user record on first sign-in if necessary and verifies the email. No shared/default password is created. The admin dashboard at /admin links to all template requests, support requests and product metrics; verified admins also get an Admin link in the workspace header.

Every private admin page and template-review API rechecks the authenticated user ID, the current database email and emailVerified. An unverified registration claiming an approved email cannot read requests, download another user’s deck, update review state or publish a design. Existing additional ADMIN_EMAILS entries remain supported but must also have verified email. Normal uploader and notification-recipient accounts receive no admin permissions. Admin login callbacks stay under /admin and exclude the login route itself to avoid redirect loops.

The shared customer login form is reused with staff-specific copy and navigation. Owner-admin Google signup skips customer trial-welcome email; existing verified-admin subscription overrides remain in force. The owner has to sign in personally—implementation does not log in to Google, create a password, send live login messages or modify a production user row.

### Admin queue operations

- `/admin` sections share navigation. Template queues can search template names, customer emails and client names, with 50-row pages; active and closed history include totals.
- Staff can close duplicate/test/withdrawn requests with a customer-visible reason. `CLOSED` is an archive state, not a deletion or publication. Files and review evidence remain available; `CLOSED`/`REJECTED` can reopen into conversion. Approved templates remain done and usable. Staging/publication still require the existing version and quality checks.
- Support tickets have verified-admin-only, version-guarded close/reopen actions. Open/closed filters, search and pagination cover the full inbox. The stored primary attachment streams through an authenticated admin endpoint; raw private URLs are never rendered. Other original attachments remain in the existing support email.
- Closing and routine status updates do not send email. Publication retains the ready-notification behavior. Replying to support uses the customer's email link.
- Metrics paginate/search all users and show plan, email verification and account activity. Report totals now use persistent per-user completion summaries with explicit legacy-history gaps; see `admin-product-metrics.md` for source definitions. Times are displayed in IST.

Customers can remove unwanted submissions from their Account list, with explicit confirmation. The owner-scoped, version-guarded operation marks the request `REMOVED`: it disappears from customer listings/download links and active staff work, but remains in staff closed history with its private source and email-delivery references. Approved template assets and existing reports are unchanged. A new upload can replace the removed submission; separate client templates remain supported. Removal does not send an email or delete storage files.

### Built-in account default

Account → Report templates presents Dark (recommended/most tested) and Light before the custom upload form. `User.defaultReportTemplate` defaults to DARK and is saved through an authenticated owner-scoped PATCH. The New Client page reads this preference to initialize its editable template choice, including the Search Console entry path. It is a starting choice for new clients, not a bulk replacement: existing client selections, approved agency designs and generated report snapshots stay unchanged. API/duplicate paths that explicitly supply a client template continue to use that explicit choice. Custom template submissions retain their independent review and per-client selection workflow.
