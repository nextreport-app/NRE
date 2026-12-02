# Meta dashboard explorer — first release

## Customer workflow

Customize your comparison keeps draft campaign/metric choices separate from the visible dashboard until Apply filters succeeds. Campaigns are searchable, with all/clear controls; metrics offer objective-aware recommendations or a custom selection. Empty choices cannot apply. Custom scopes support up to 100 campaigns; All campaigns retains full-account scope without this filter limit. Scope is labeled Account totals or Selected campaigns totals. Metric-only changes reuse loaded facts; campaign changes fetch selected-scope totals. Invalid/stale selections produce a reviewable error rather than silently dropping campaigns. Refreshing/changing comparison dates retains valid applied filters. A failed ordinary apply leaves the old view intact.

Saved client views persist campaign/metric filters on the client, not dates, monitoring settings or wizard preferences. The UI states that views use the current comparison dates. Views support create/update/load/delete, up to 20 per client, and are bound to the linked Meta account. Re-linking a different account cannot restore another account's filters. Concurrent writes use optimistic locking.

## Data accuracy and boundaries

The authenticated, owner-checked explorer endpoint validates campaign membership against the current saved snapshot and requires its checked-at timestamp. It makes read-only account-level Meta queries filtered by selected campaign IDs, preserving unique reach rather than adding campaign reach. Returned spend/impressions must agree with selected snapshot totals, and a concurrent source/account change rejects the response. Optional unavailable provider fields remain unavailable. Existing per-campaign facts remain the comparison source; the source timestamp and selected-scope fetch timestamp are shown separately. Requests are rate-limited. Subscription/verification and resolved provider credentials follow the existing monitor service's guards. Filtering never runs monitoring checks, changes campaign settings, or queues emails.

Mixed objectives retain separate result/cost groups and weighted costs/ROAS. Custom metrics still respect objective relevance, and inapplicable selections are explained. Empty metric tables are hidden. Campaigns with zero selected-period spend remain excluded from campaign cards.

## Exports and print

CSV/Excel export the applied scope only: account totals plus included spending campaigns, selected metrics, source/scope timestamps, dates, currency/timezone, campaign IDs, current/previous values, absolute/percentage changes and comparability. Numeric spreadsheet cells remain numeric. Formula-like text is escaped. Excel loads only when requested. Files are named performance-data, not report decks; no report records, credits, PPTX, Word output or live share links are created.

Print / Save PDF uses a dedicated performance-data snapshot header, hides controls/navigation, opens collapsed result panels temporarily, prints comparison tables, and restores panel states afterwards. Browser output was inspected as PDF text. A separate Generate a client report link enters the existing wizard for presentations.

## Validation

- 497 API-suite tests passed, including authenticated/foreign-client access, selected-scope reach, stale/mismatched totals, source races, rate limits, saved-view CAS, duplicate names and account binding.
- 227 performance/Meta-helper/dashboard tests passed, including selected additive totals, metric families, export scope, formula escaping and filtered Meta query parameters.
- Workspace SSR visual fixtures passed; TypeScript and targeted ESLint passed; diff checks clean.
- Six mocked browser cases: 320/390/1440px and light/dark. Verified failed apply rollback, metric-only no-fetch, saved-view create/load/delete, refresh retaining filters, actual CSV/XLSX downloads and workbook values, print styles/PDF, panel restoration, no page overflow/runtime errors. Screenshots reviewed.
- Prisma schema validated; production webpack build passed.

## Deployment and scope

Includes one additive nullable Client.metaDashboardViews text column and migration 20261202180000_meta_dashboard_views. Follow the repository's normal migration-before-deploy workflow. No database migration or live account/provider/report/email mutation was performed during validation; browser and route tests used synthetic data/mocks.

Ad-set/ad drill-down, public read-only share snapshots and deeper contribution analysis are subsequent work; they are not represented as available in this first release.
