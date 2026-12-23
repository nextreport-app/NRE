# NextReport: first 100 customers launch review

Date: 23 December 2026. Starting source: `c33d52ff87ba9b5e0d9f3374c8b682aa46096c00`.

**Recommendation: Conditional Go for a controlled core reporting launch.** The
verified defects below are corrected. Business-managed Social Pages remain an
external acceptance condition: Meta's new `business_management` request is
**Review in progress**, according to the owner's latest screenshots. Approval
and a fresh successful Page/Instagram connection must precede claiming that
workflow is ready for all customers. Deployment and live acceptance are separate
from local verification; see the release receipt in the conversation.

## Evidence and scope

The audit independently inspected the current source, 55 page files and 155 API
route files. It used a migration-free production build, disposable PostgreSQL
database `nextreport_launch_verify`, synthetic accounts and controlled provider
responses. No real customer emails, payment events or paid generation were
triggered. Initial findings were reported before implementation; later terminal
state and calendar-label reproductions were also reported before fixing them.

| Area | Current evidence | Remaining boundary |
| --- | --- | --- |
| 1. First value and onboarding | Built public/account/client pages, first-report guide, validation, lost-response and retry browser tests | Actual fresh-user consent/inbox experience and unassisted usability |
| 2. Reporting accuracy | Independent CSV arithmetic for spend, weighted ratios, mixed objectives, zero results and excluded dates; renderer/accounting suites | Real Meta API/export parity requires identical completed periods, account and attribution settings |
| 3. Dates, currencies and geography | Source-local calendar, DST, month-end and pricing regressions; six simulated Cloudflare country cases; calendar-label defect fixed | Real India/non-India edge requests and current trusted-proxy configuration |
| 4. Connections and devices | Ownership, pagination, expiry/revocation and concurrent session suites; direct-Page callback regression | Owner confirms Drive, GA4 and GSC work for non-test Google accounts. Business-managed Social Pages still await Meta review and real reconnection |
| 5. Wizard and recovery | Four Meta report types, API failure/retry and CSV-to-ready browser paths; capacity, idempotency and terminal-state database tests | Native mobile browsers and real provider latency; no live paid generation in this audit |
| 6. Browser and native reports | Both designs, both viewer themes, long names, zero results, creative pagination and demographic sections; actual PPTX rendering and LibreOffice inspection | Microsoft PowerPoint and Google Slides native acceptance; existing generated files retain their saved content |
| 7. Desk, Library and automation | Actual local Library/history/copy/open and maintenance completion/Undo; schedule configuration/retry and database matching tests | One real scheduled occurrence and its operational timing |
| 8. Delivery | Durable intent, approval, recipient/attachment, overlapping worker and uncertain-provider-outcome regression suites | Provider acceptance is not inbox arrival; real inbox delivery and current email service configuration remain external checks |
| 9. Dashboards | Meta, Social, GA4 and GSC period updates, empty/failure/retry states and ownership/source-version suites | Real source parity, provider limits and native mobile interaction |
| 10. Compass and Coach | Evidence, missing/stale/conflicting source, experiment and failure recovery tests; real queue/database concurrency with mocked transport | Production source availability, recommendation usefulness and actual briefing arrival |
| 11. Customer isolation | Cross-owner private client/report/download/history rejection; unpublished public share rejection; two-device session and logout tests; route/input/webhook/retention suites | Bounded defensive verification, not an independent penetration test |
| 12. Billing and limits | Real PostgreSQL capacity/webhook idempotency tests; regional prices and entitlement suites; installed payment SDK compatibility | Test-mode settlement or reconciliation of a legitimate existing transaction; no live charge triggered |
| 13. Speed and scale | Bounded concurrency, timeout/retry, cache and action-request contracts; 100 due synthetic briefings and 20 simultaneous Drive reservations | Provider/network time and production load capacity are not established by mocked timings |
| 14. UI, accessibility and navigation | 380 built page/layout checks across five widths and both themes; 65 internal destinations; focused keyboard, menu, copy, failure and template contrast checks | Physical iOS/Android behavior and comprehensive assistive-technology evaluation |
| 15. Operations and costs | Deployment/rollback/backup scripts and guarded tests, queue/heartbeat/error boundaries inspected | Current VPS timer, recent isolated restore, key custody, production alerts and measured customer cost |
| 16. Launch decision | Confirmed defects fixed; external checks explicitly retained below | No blanket claim that every device, live integration or customer dataset is certified |

## Confirmed findings, reproduction and correction

| ID / priority | Reproduction and evidence | Correction and regression |
| --- | --- | --- |
| F1 — High | Pause a failing generation after its initial read, complete it in another transaction, then resume the failure: the old code overwrote COMPLETE with FAILED. Separately, fail/refund and then complete: the old code published after refunding the trial credit. Both deterministic PostgreSQL tests failed before the fix. | Conditional failure/refund finalization and refusal to complete an already failed generation. `generation-terminal-state.postgres.test.ts` checks both races, quota and outcome receipts. |
| F2 — High | Generate a calendar report on August 1 from an export ending July 19. Monthly/quarter cover and filename said June 19–July 19 while totals used July. A completely older export could move the empty selected month into May/June. Four new CSV-based regressions failed before the fix. | Calendar start stays fixed; only its end is capped when source data exists in the period. Empty periods remain in their selected calendar window. Monthly, quarter, YTD, filename and totals checks pass. Rolling week/month windows retain their existing behavior. |
| F3 — High | Return a usable directly managed Page with approved Page scopes, but without optional `business_management`, during the business-Page connection flow. The callback rejected it. | Accept usable authorized direct Pages; zero Pages still cannot report success. The callback route regression failed before and passes after. This does not grant Meta permissions or resolve the separate pending portfolio review. |
| F4 — Medium | The worker fetched one due Compass briefing per five-minute tick. A simultaneous 100-item backlog needed roughly 8 hours to drain even with instantaneous providers. | Fetch up to 100, run at most two concurrently, stop admitting new work at the shared deadline, and leave unstarted rows due. Real PostgreSQL tests accept 100 synthetic intents and prove overlapping workers do not duplicate them. This is not a live provider throughput SLA. |
| F5 — Medium | Simultaneous Save to Drive requests could independently create the same export; a lost upload response made immediate retries risky. | Durable ten-minute reservation per owner/report/destination/file revision on both export routes. Safe pre-write failures release it; successful or ambiguous writes retain it and explain recovery. Twenty concurrent database reservations yield one winner. The guard is bounded; it does not promise permanent deduplication after its expiry. |
| F6 — Medium | Replace a client logo with another file of the same format. The stable Blob path was written without the SDK's overwrite flag. The SDK-contract regression failed before the fix. | Explicit overwrite for the current client-logo path; obsolete-format cleanup and immutable agency-logo revisions remain intact. |
| F7 — Moderate advisory | Fresh dependency audit found Axios 1.21.0 through Razorpay, GHSA-26pv-57r2-4g6r. The advisory's unusual base-URL precondition was not shown exploitable in this app. | Scoped Razorpay Axios override to 1.23.0; installed SDK request-contract test uses an in-process transport. Fresh dependency audit reports zero advisories. |

Regression files and the new database gates are included in CI. No database
schema or migration changed in this release. Old generated report files are not
rewritten; generate a new file to see the corrected calendar labels.

## Validation record

Artifacts are in `/workspace/nextreport-launch-verification`; provider tokens,
production logs and customer records are not included.

| Check | Result |
| --- | --- |
| Full application suite | 5,753 Vitest tests passed across 670 files, plus 25 Node tests; 99 Vitest cases skipped in that run (98 opt-in database cases subsequently passed separately, one optional private-workbook case unavailable) |
| Explicit disposable PostgreSQL suites | 98 tests across 16 files passed; no external deliveries/payments |
| Calendar correction | 193 focused tests passed, including four new regression cases |
| Dependency audit | Zero advisories at the audit's registry snapshot |
| Built site/layout inventory | 380 page checks, 320/390/768/1024/1440 px, Light and Dark; no detected document overflow, page exception, error boundary or missing in-page anchor |
| Internal links | 65 destinations checked without a failed destination |
| Focused wizard browser checks | 24 API import/type/theme/width cases and four CSV-to-ready cases; provider/generation responses controlled |
| Dashboard interactions | 24 update/failure/retry cases across all four sources, phone and desktop widths, both themes |
| Coach/Compass/client/schedule recovery | 28 cases; retained drafts, stable retry IDs, cancellation, deadline and settings reload |
| Guide/CRM/Compass interactions | 24 synthetic browser cases across four widths and both themes |
| Library, maintenance and sharing access | Six groups of actual local API/browser checks; complete history, copy/view, completion +7 days, Undo and private/public access boundaries |
| Simultaneous sessions | Nine checks; two devices remain usable, other-owner reads denied, one logout leaves the other signed in |
| Geography | Six simulated trusted country headers; INR for IN only, USD for others/unknown; stale browser currency preference ignored |
| Report appearances | 120 synthetic report/viewer-theme/public/editor/width cases; no sampled contrast failures or document overflow |
| Native report packages/layout | 12 generated decks, 98 slides; 14 packages including raw GA4 templates; no missing package relationships, generated placeholders or extracted text outside a page |
| Final built-page performance | 24 cold-cache local navigations across Home, Clients, Library, wizard, Meta dashboard and Compass, both themes. Desktop LCP 0.21–0.74 s; configured mobile throttling LCP 1.31–4.36 s, maximum sampled CLS 0.048 |
| Operations scripts | 21 Node and 77 Python cases passed; eight separately guarded historical cutover tests skipped |
| Strict lint and types | Passed; ESLint allows zero warnings. Results in `final-lint.log` and `types.log` |
| Production build | Passed with Next 16.4.6 using the migration-free Webpack command; final result in `final-build.log` |

Live access to `nextreport.net` is blocked by this Cloud environment's HTTP
allowlist (CONNECT 403). No alternate domain/IP or proxy bypass was used. A
successful Hostinger workflow establishes pinned activation/readiness, not a
replacement for affected authenticated live journeys.

The performance sample uses Chromium at 390 px with 4x CPU throttling and network
conditions configured to 150 ms latency / 1.6 Mbps download, against loopback and
small synthetic data. It is not field Core Web Vitals or a production load test.
The cold Meta dashboard is the slowest view (3.60–4.36 s LCP); its populated view
depends on client hydration and the initial data request. This remains a measured
performance follow-up for real-device/production profiling, rather than a claim
that every page meets the 2.5-second LCP target. No failing interaction or frozen
navigation was observed in these samples.

## Required live and physical-device acceptance

Use [the existing step-by-step acceptance checklist](audit-live-acceptance.md)
to record tester/date/device and report/schedule IDs. The owner has already
confirmed the three Google integrations outside the test-user list; do not
mislabel that confirmation as an automated live test.

1. **Social:** after Meta approves `business_management`, reconnect through
   Connect business Pages and consent with the intended Facebook profile. Refresh
   Pages, select a known managed Page and its linked professional Instagram
   account, and update the range. Expected: actual accessible assets and source
   figures, with no missing-portfolio-permission message. Approval alone does not
   update the old token. App-role testers can test preapproval when properly
   assigned; normal customers still need the required approved access.
2. **Core workflow on iPhone/Safari and Android/Chrome:** with a disposable
   client, exercise import, campaign/objective/metric selections, preview,
   generation recovery and Library history in both themes. Expected: usable
   touch/keyboard controls, no page overflow or frozen navigation, one intended
   report, preserved choices after a recoverable failure.
3. **Figures and files:** use one completed source period with identical account
   and attribution settings. Compare source spend/results/ratios/dates with the
   dashboard, browser report and new PowerPoint; open that file in PowerPoint and
   Slides. Expected: same source units and period, correct zero/N/A, readable
   native slides and correct links. Microsoft PowerPoint and Google Slides were
   not exercised directly; LibreOffice rendering is supporting evidence only.
4. **Delivery and scheduling:** inspect one planned test automation/briefing and
   an email to an owner-controlled test inbox, with deliberate opt-in. Expected:
   one intended run/message, correct time/recipient/attachment/reply-to and visible
   failure recovery. Mark-as-sent changes the task date without sending. Inbox
   arrival is checked separately from provider acceptance. Disable disposable
   schedules afterward; do not use real client recipients for acceptance.
5. **Region, billing and operations:** check India and non-India pricing through
   real regional access; reconcile a legitimate existing payment or use isolated
   test mode; review current VPS heartbeat, backup/isolated-restore evidence,
   recovery-key custody, alerts and rollback revision. Expected: correct enforced
   currency/entitlement and a current recoverable operational state. Do not reset
   production or make a live charge just to close this checklist.

## Capacity and cost boundaries

Current launch limits include ten trial reports, one active generation per
customer, three active global generations, a ten-minute generation lease and
bounded request/AI work. They constrain risk; they do not establish customer
margin. Production CPU/render/storage/email/AI usage, external provider latency,
support demand and backup/storage growth must be measured before a broad paid
acquisition push. No dollar-per-customer estimate is asserted without those
measurements. Track real usage and provider budget alerts during a small rollout.
