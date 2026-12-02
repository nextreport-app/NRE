# Meta dashboard customization consolidation

## Behavior

The top customization card contains Campaigns, Ad sets, Ads and Metrics. A single **Save customization** action applies and remembers one client/account-specific selection for the next visit. Reset restores and saves defaults. Named saved-view management is no longer displayed. Existing legacy views remain stored but are not automatically chosen; no migration is required.

Ad-set choices load under a selected campaign. Ads load under a selected ad set. Lists have search, ten-item pages and persistent cross-page selections (up to 50 ad sets and 50 ads). Excluding a campaign removes its selected descendants; removing an ad set removes its selected ads. Date changes prune unavailable campaign/metric options, without turning an empty explicit selection into All campaigns.

Campaign totals cover selected campaigns. Selected ad sets and ads appear in separate comparison sections, with their own source/fetch dates and objective-specific metrics. They do not silently change the meaning of campaign/account totals. Per-campaign Explore/View ads buttons and the bottom budget-settings link have been removed. CSV/Excel downloads for each child group include only selected entities and chosen metrics; main exports remain account/campaign data. Print includes loaded selected comparisons.

## Exclusion fix

Previously a live scoped query had to match saved spend within two cents and match impressions exactly. Attribution/reporting drift caused a 409, leaving all old campaign cards visible. Filtering now uses the saved campaign rows as its consistent source and computes additive totals from that subset. The optional scoped read supplies unique reach only if dates and delivery totals match. If verification fails, the exclusion still applies; combined reach/frequency remain unavailable, never summed or filled with full-account values. Single-campaign reach can safely use that campaign's saved count. Other live supplemental metrics are not mixed into saved totals.

Unsaved changes hide comparison results behind an explicit Save customization prompt and disable export/print. Failed saves never display the old campaign list as if the pending filters had applied. Restoration errors expose Reload customization instead of silently showing an unrestricted dashboard.

## Isolation and safety

Preferences are tied to the connected Meta account, with ownership and source-version validation and optimistic writes. Ad/ad-set ancestry remains verified by the existing drill-down route. Catalog-only selection requests skip unnecessary creative/goal enrichment; result requests return/enrich only explicit selected IDs. Source changes invalidate child requests/results. No monitoring email, campaign-budget or report-generation behavior changes.

## Validation

- API suite: 513 tests passed; final focused route/customization run: 29 passed, including an additional combined-reach drift case.
- Performance/dashboard regression suite: 216 passed.
- TypeScript, targeted lint and production webpack build checked.
- Mocked browser flows passed at 320, 390 and 1440px in light/dark: exclusion failure, successful subset application despite optional scope drift, cross-page ad-set selection, ads, metrics, saved restoration, source refresh, descendant removal, actual CSV/XLSX downloads and print. No overflow or browser exceptions.
- Screenshots, exports and PDF reviewed locally under `/workspace/review-artifacts/meta-customization/`.

Validation used mocked provider data. No live client records, emails, campaign settings or reports were modified.
