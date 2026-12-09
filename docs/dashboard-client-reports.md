# Client reports from performance dashboards

GA4 and Search Console dashboard snapshots can be exported through `/clients/[id]/reports/performance/new`. Meta keeps its existing wizard; Social is unchanged.

The dashboard link carries the **applied** current dates, snapshot `checkedAt`, source and a safe dashboard return URL. Draft dates must be applied first. The owner-only preview/generation API reads saved snapshots scoped to the current property/site and provider-grant hash. The numeric figures are never accepted from the browser. Matching dates and capture timestamp are required; source replacement, active refresh and failed snapshots produce a recoverable 409. No provider request is made during export.

`src/lib/performance-reports/model.ts` produces one immutable, source-specific document. It includes comparison tables, deterministic client-readable summary, selected-period breakdowns, daily observations and source-quality notes. Zero and missing values are distinct. Missing daily observations break chart segments. Rate changes use percentage points. Search Console's anonymization and reporting delay are explained; per-query/page comparisons are not invented from totals.

The existing PPTX template package provides masters, layouts and delivery-compatible packaging. The new renderer builds bounded native text/table slides and editable chart paths, with eight rows per table slide and one scale per trend metric. Full long labels remain in the browser report, with shortened labels and an explicit note in the deck. Browser charts keep axis labels outside the scaling SVG for mobile readability.

Generated files use the existing `WEBSITE` report family and capacity/trial/subscription, storage, completion, download, retention and Drive conversion paths. Source is explicit in the saved `kind: performance` document. GA4 uses `platform: GA4`; Search Console uses its own `platform: SEARCH_CONSOLE` classification and a Search Performance display name. The library reads only platform/type metadata to label these reports; it does not load every report's large summary JSON. An additive Platform enum migration adds SEARCH_CONSOLE without changing existing rows; apply it before deploying the app.

Public `/r/[token]` and authenticated report preview support this document kind. Existing publication/approval guards still apply. Unsupported ads copy editing is hidden and direct edit URLs redirect to the read-only preview. Users can choose included sections before generation, edit the downloaded deck, or edit a converted Google Slides copy. Reopening a generated result reads the saved report and does not generate a second copy. Drive connections are rechecked when returning focus from OAuth.

Tests cover snapshot ownership and connection binding, exact dates including 30/90-day custom ranges, replacement conflicts, null/zero behavior, XML escaping, pagination, native chart paths, guards/refund on generation failure, library classification and public publication. Browser checks use mocked provider/delivery responses; live Drive conversion requires a connected Google account.

## Wizard design parity (design version 2)

The browser uses the wizard's `SlideCard` and `MetricGrid` components, canvas, cover treatment, icon assets, typography and public download header. Overview cards retain prior-period figures and changes. Other sections use the wizard table and bordered chart surfaces. Both report sources share metric-icon selection with their PPTX cards.

Decks use the wizard's cover and metric-slide builders, shared table builder, source-appropriate labels and template backgrounds. Native comparisons remain on separate table slides so the metric-card presentation does not remove any data. Long labels are explicitly abbreviated only in the deck.

Owner-only `POST { action: "refreshDesign", reportId }` on the performance-report endpoint regenerates a completed export from its frozen summary document. It reserves no generation credit and makes no provider request. A conditional update protects against concurrent report changes; old or unused blobs are queued for cleanup. Share tokens and figures remain unchanged. Browser reports inherit the new presentation after deployment; existing downloaded files do not. Refreshing clears the saved Slides URL so the owner can save an updated copy. Existing Google Drive files are not modified or deleted. The result page and authenticated report preview expose the refresh/export workflow.
