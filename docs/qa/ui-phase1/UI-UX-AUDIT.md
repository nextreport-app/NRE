# NextReport · Phase 1 design review

**Checkpoint — review before implementation.** Baseline commit `d60104ada91b21644fcbae69de3a8262fdeebee8` matched remote main. Local branch `audit/ui-phase1-d60104ad`. No application changes, deployment or production writes.

**Recommendation.** Fix the Report Desk form first. Preserve the layout of the other pages until additional testing identifies a reason to change it. No P0 observed in scope. One P1, four P2 and four P3 findings remain open. This is a baseline, not release approval.

**Local follow-up, Batches 1 and 2.** Findings 01, 03, 04 and 06 have local fixes. The table and coverage matrix preserve the original evidence. No deployment. See [regression record](BATCHES-1-2.md).

## Priority findings

|ID|Observed evidence and user impact|Proposed fix and acceptance check|
|---|---|---|
|01 · P1|Reports → Report Desk → Add maintenance task in dark mode. Client label #eff0f5 on #edf3ff measures 1.02:1. Helper text #adb3c0 measures 1.88:1. This obscures the distinction between creating a reminder and scheduling a report. Confirmed at 390 and 1440px. See desk-form captures.|The light rule in src/app/workspace-report-polish.css at 1141 has higher specificity than the dark rule at 1142. Scope the surface by theme or use the existing semantic panel token. Test the open form before and after picking a client in both themes. Require 4.5:1 for normal text.|
|02 · P2|19 of 48 entry checks, including some redirects, showed “Automated Meta Ads Reports in 2 Minutes” as the tab title. Users cannot distinguish billing, clients, report creation or library tabs.|Give destination pages descriptive metadata and distinguish Reports query tabs. Preserve private robots directives and exclude client identifiers. Check both direct entry and navigation.|
|03 · P2|Book demo and Contact text inputs computed to 15px at 320 and below 16px at 390. This risks focus zoom on iOS. No physical iPhone test yet.|The marketing-detail.css input selector at line 21 defeats the phone rule in globals.css. Preserve desktop sizing, enforce at least 16px for mobile text entry and test Safari with the keyboard open.|
|04 · P2|At 320px the signed-in navigation wraps Reports onto its own row. This pushes actions down and reduces space for the wizard and dashboards. It remains reachable.|Review Nav and workspace-report-polish.css around 926. Use the existing menu pattern or intentional compact layout. Preserve all destinations, active cues, 44px touch height and keyboard access. Test long translations.|
|05 · P2|Account and client settings and the saved-report panel use “Shared Drive” or “Shared Google Drive” to mean a connection used across clients. It can imply that a private file is shared.|Use “Default Google Drive account” and “Client-specific Google Drive account”. Keep file visibility as a separate explicit status. Preserve delivery, consent and permission logic. Update copy assertions only after checking semantics.|
|06 · P3|Targeted axe scans flagged heading skips on login, imported-report setup, the deferred website page, pricing and Report Desk in both appearances. The first four footer-related occurrences across the sample come from the shared h3. Pricing starts its plan cards at h3.|Review footer-link-column.tsx and currency-pricing.tsx. Use a meaningful section level and retain visual styles. Recheck the heading outline.|
|07 · P3|Opening the performance report builder without dates displays an error and no visible h1. The path back says Reports but instructions require a dashboard.|Retain date validation. Add a page heading and a clear return to the appropriate dashboard where possible. Test a valid date selection separately.|
|08 · P3|The legacy website report URL displays an unrelated Google Ads and TikTok launch message with a Meta action.|Use a website-specific explanation and relevant working dashboard links. Keep legacy generation disabled, consistent with src/lib/meta-launch-scope.ts. Check whether inbound links remain.|
|09 · P3|docs/light-first-workspace.md describes public dark defaults. The current theme boot code defaults to light. Three production HTML responses also declare light.|Align the guide with src/lib/site-theme.ts and document the separate report appearance preference. Keep existing choices intact.|

## Baseline and limitations

- See [route coverage](UI-COVERAGE-MATRIX.md) and [source inventory](INVENTORY.md). 55 pages, 17 app shell and boundary files, 300 component TSX files including 54 under report-upload-wizard, four stylesheets and 156 route handlers. File counts are inventory, not claims of individual review.
- Next.js 16.4.6 App Router, React 19, Tailwind 4, Inter and Geist Mono. Global CSS plus workspace and marketing layers. Existing light, dark and system preferences. Prioritise small shared fixes over a parallel design system. Preserve report theme isolation.
- Production read-only checks used certificate-verified HTTPS GETs on /, /pricing and /login. Direct Chromium rejected the certificate in this environment. No bypass. Live browser appearance and active Hostinger commit were not independently reconfirmed in Phase 1.
- Local Next production build ran on loopback using a new isolated PostgreSQL schema, a synthetic paid account and one unconnected example client. No real OAuth, charges, email or sharing. Only local fixtures were written. No production migration. Public and signed-in states used separate browser contexts.
- Chromium returned final HTTP 200 on 48 entries covering 45 route patterns, including redirect paths and three extra Reports tabs. Four layout samples per entry at 1440×900 and 390×844. No document-wide horizontal overflow in 192 probes and no captured page exceptions. The broad sweep set the rendered theme attribute directly. It does not test theme persistence. Additional touch emulation used system dark on 18 entries at 320×568. No page overflow there either. Screenshots were sampled and reviewed, not exhaustive.
- Targeted desktop axe checks on 18 entries in both themes covered contrast, accessible names, labels, heading order, main landmark, selected ARIA checks and nested controls. Manual interaction exposed issue 01 beyond the initial scans. No WCAG certification implied.
- 57 distinct internal path/fragment values observed after omitting queries. Two Meta fragments for budgets and the decision journal did not resolve in an unconnected state. Both are conditionally rendered. Verify with a connected fixture before calling them broken. OAuth actions, query semantics, downloads and external links need separate checks.
- Report Desk, library, automation, Compass, GA4, Search Console, Meta, revenue and Social Stats received initial-state checks. Content Coach depends on an applied social page. Populated graphs, real data, saved drafts and approvals were outside this baseline. Google Ads and TikTok reporting are intentionally deferred. Do not enable them as a UI fix.
- Isolated mock Meta wizard tested weekly, monthly, comparison and day breakdown in Chromium at 320, 390 and 1440 in both themes. All 24 scenarios reached step four after simulated failure, retry, campaign selection and metrics. No final generation or delivery. Daily and Creative, file imports, saved states and real providers still need coverage.

## Reusable test record

|Check|Result|
|---|---|
|Next build with webpack, including TypeScript|Passed. Used the build command without migration wrapper per docs/HOW_TO_SHIP_A_CHANGE.md.|
|npm run lint|Passed with zero warnings allowed.|
|Targeted Vitest|101 tests in eight files passed. Suites covered workspace and report themes, performance navigation, SEO, library actions, auth shell, wizard draft entry and metric selection.|
|scripts/check-meta-wizard-browser.cjs|12 light and 12 dark cases passed with synthetic responses.|
|Final local checks|See [Batch 6](BATCH-6.md) for regression results, Lighthouse and external follow-up.|

## Proposed scope and resume checklist

Planning estimates are reviewable batches, not a weekly usage or time guarantee. Start with the first two. Expect roughly 8–14 application and test files there depending on shared coverage. Re-estimate after each batch.

- [x] Inventory source, preserve original changes, confirm main, branch locally.
- [x] Build and test baseline, collect synthetic screenshots, map remaining states.
- [x] 1. Report Desk dark panel and open-state regression. About 2–4 files. Check both themes, 320, 390 and 1440px.
- [x] 2. Shared mobile form sizing, header layout and headings. About 6–10 files. Check menus, keyboard, zoom and tablet breakpoints.
- [x] 3. Destination titles, Drive terminology, fallback messages and theme guide. See [Batch 3 evidence](BATCH-3.md).
- [x] 4. Add isolated admin, archived, copy, saved and shared report fixtures for the ten missing routes. Exercise wizard branches, exports, approval and email previews locally. See [Batch 4](BATCH-4.md).
- [x] 5. Add connected dashboard fixtures for Compass, Content Coach, performance, dates, tables, charts, comparisons and partial/error states. Validate dashboard deep links with prerequisites. See [Batch 5](BATCH-5.md) for coverage and limits.
- [x] 6. Local website QA, public SEO, navigation, responsive and account checks, full local regression, release and rollback notes. See [Batch 6](BATCH-6.md).
- [ ] Follow up on physical devices, Firefox, WebKit, the optional workbook fixture, external links and live search validation. Hosted CI and deployment require a separate release instruction.

Recheck main before resuming. Reuse the evidence for unchanged pages and rerun affected shared surfaces. Keep test artifacts outside Git. Separate product dependencies remain external Meta onboarding and Razorpay UPI recovery. Neither was retested here.
