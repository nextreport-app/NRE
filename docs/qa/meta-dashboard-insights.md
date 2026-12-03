# Meta dashboard live insights

## Delivered behavior

Account totals remain first. Three analysis sections follow before campaign comparisons:

- **Daily performance trends** opens initially. A responsive SVG chart compares the two saved periods by day index, with a selectable metric, keyboard arrow navigation, touch-friendly day controls and both actual dates/values. Missing days remain gaps rather than fabricated zeros. The chart measures its container, keeping labels readable on mobile.
- **Platforms & placements** loads on expansion. Users switch between platform aggregates and individual placements, choose a metric, see spend share and compare current/previous values. Platform totals are calculated from raw counts/spend, never averages of placement ratios. Rows are ordered by spend and zero selected-spend rows are omitted.
- **Creative explorer** loads on expansion. It shows eight spending ads per page with search, safe thumbnail, headline/copy, destination when available, current delivery status and objective-specific comparison metrics. Multiple-asset ads identify the shown text as an example; performance belongs to the whole ad. Copy/preview are explicitly current and may differ from assets used earlier in the selected period. Current ad-set configuration cannot establish historical settings; unknown baselines remain unavailable.

All sections use the applied **campaign** selection, comparison dates and metric families. Selected ad-set/ad comparisons elsewhere remain separate. Results are live queries with their own fetched time; saved account/campaign facts may differ as Meta attribution updates. Chart metric changes and placement grouping are client-side. Closing/reopening a loaded section or revisiting a cached creative page avoids redundant reads. Refresh invalidates that section's cache. Source/scope changes remount and abort/invalidate previous requests.

## Metric integrity

Common metrics: spend, impressions, link clicks, link CPC, CPM and all-click CTR. Known objectives have separately labeled result/cost series; purchase goals add ROAS. Relevant landing-page, add-to-cart, checkout and conversion-value metrics follow the existing dashboard's objective pack. Mixed goals are never added into a universal result total; cost denominators use only the corresponding campaigns' spend. Historical primary values are suppressed where the saved comparison's goal evidence is not comparable.

The objective dictionary maps exact supported event aliases. Equivalent alias counts are never summed; conflicting or duplicate evidence stays unavailable. Omitted actions are not assumed to be zero. Unknown/custom event mappings are not guessed. Unique reach/frequency are deliberately absent from cross-campaign/day/placement aggregates. Some conversion breakdowns may be restricted by Meta; a section error does not replace the main dashboard.

## API and isolation

`POST /api/clients/[id]/performance-insights` accepts a fixed analysis kind, campaign scope and source timestamp, plus bounded creative pagination/search. Dates come from the owned saved snapshot. It checks authentication, ownership, subscription/verification, rate limits and snapshot version before provider calls and rechecks snapshot/account/owner afterward. Both periods are awaited, scope/date/delivery/duplicate rows validated, and incomplete pagination rejected. Queries use unified attribution and impression report time, with bounded pages/rows.

Trends use campaign-level daily insights. Placements use campaign-level full-period `publisher_platform,platform_position` breakdowns. Creative comparisons use ad-level full-period insights, with only the displayed page receiving goal and creative metadata reads. Metadata account/campaign/ad-set ancestry must match; explicit foreign metadata rejects the request. Optional metadata failure preserves observed delivery metrics, with unknown primary results unavailable.

Creative URLs expose only safe Meta CDN thumbnails and credential-free HTTP(S) destinations. Text is bounded and React-escaped. Current status is clearly labeled. No raw settings, API tokens, unsupported inference or management controls are sent to the browser. No migration, monitoring email, campaign edit or report-generation change is included.

## Validation

- API suite: 523 tests passed. Final focused performance/dashboard/API/helper validation passed 264 tests; additional creative-mask and per-thousand unit checks passed 12 tests.
- TypeScript and targeted ESLint passed. Production webpack build passed; final build passed after the visual refinements.
- Six mocked browser runs: 320/390/1440px, light/dark. Verified lazy sections, responsive chart height/labels, keyboard navigation, gap rendering, metric changes without fetches, platform/placement grouping, section-local failure and retry, creative copy escaping, multi-asset labeling, pagination/search, campaign exclusions, source refresh, no exports and no horizontal overflow/runtime errors.
- Artifacts under `/workspace/review-artifacts/meta-insights/`.

All provider/browser validation was mocked. A connected-account post-merge check is still needed to verify real data availability for each account's objective, placement combination and creative format. The official API field capability references are in `docs/product/meta-dashboard-api-options.md`.
