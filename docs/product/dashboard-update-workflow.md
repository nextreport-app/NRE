# Dashboard update workflow

The signed-in app shell prepares connected performance sources once per in-memory viewer session, even when the user enters through Home or Clients. Meta Ads starts with seven completed days; Social Stats, GA4 and Search Console start with 30. Preparation is bounded to two client workspaces (and two social Pages) concurrently. Social prepares Facebook and linked Instagram content and overview snapshots for every connected Page. No social content is persisted to browser storage.

Navigation and unapplied filters do not initiate background preparation. Reconnecting a provider invalidates owner-scoped caches and permits another initial preparation. Default-range provider jobs are reused for the session; explicit Update remains available for changed selections or failed/stale results. Existing provider limits and in-flight server refresh handling remain in effect.

Dates, Social Page/platform/activity, content format/sort, and Meta trend campaign choices are staged. Update applies them. Social retains the applied view and identifies it while a different Page/platform is staged. Each section uses the shared Update / Updating… / Up to date ✓ control. Successful results must carry source timestamps; failures do not become success states. Social's main control waits for both overview and content, and reports either section's failure.

Validation: owner-isolated preparation and job-cache tests, shared control tests, and browser checks of actual components at 390px and desktop widths. Scenarios include initial preparation, navigation deduplication, reconnection, staged selection changes, successful refresh, provider failure and retry. Live provider permissions and rate limits still determine which connected data is available.
