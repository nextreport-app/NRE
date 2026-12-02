# Meta ad-set and ad drill-down

Each spending campaign now opens a lazy, read-only ad-set comparison. View ads opens that ad set's children while preserving the saved comparison dates. Search, ten-row pages, optional previous-period-only delivery and local page caching keep navigation manageable. Source changes invalidate child data; failed requests preserve the last visible results and Retry repeats the failed query.

Results use each child's reported optimization goal and current ad-set conversion configuration, never the parent campaign's objective. Missing evidence stays unavailable, explicit zero stays zero, and changed result definitions suppress misleading result/cost comparisons. Named custom conversions remain distinct from standard purchase and lead events. Current configuration cannot establish historical settings; the interface explains that limitation. Reach is never summed across children.

The route verifies ownership, subscription, source version, campaign membership and ad-set account/campaign ancestry. Both periods are scope/date/duplicate checked. Metadata reads are limited to the displayed page. A final source check rejects races. Preview URLs allow only HTTPS Meta CDN images without credential query parameters; status is explicitly current, not historical. Missing previews or goal metadata produce partial warnings.

Displayed-page CSV/XLSX exports include hierarchy IDs, dates, source/fetch times, result definitions, comparability and the chosen metrics. Main exports remain account/campaign data. Loaded expanded child views are included in print; navigation and unloaded panes are omitted. Report generation is unchanged.

The explorer now passes its applied source timestamp to the dashboard so an older visible comparison cannot open children against newly refreshed dates.

## Validation

- API route suite: 505 tests passed.
- Performance, dashboard and Meta helper suite: 238 tests passed.
- Broader Meta sync/wizard regression suite: 259 tests passed.
- TypeScript and targeted ESLint passed; production webpack build passed without running migrations.
- Mocked browser checks passed in light/dark at 320, 390 and 1440px: hierarchy navigation, retry, search, pagination/cache, previous-only rows, metric mask, CSV/XLSX downloads, print and source invalidation. Existing explorer regression checks also passed at those sizes/themes.
- Local review artifacts: `/workspace/review-artifacts/meta-drilldown/`.

No new database migration. No production records, monitoring emails, campaign settings or reports were changed during validation. Live Meta response verification remains a post-merge check with a connected account. Share links and contribution analysis remain later phases.
