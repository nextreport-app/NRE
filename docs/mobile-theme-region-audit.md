# Mobile, theme, report-template and regional audit

This follows the navigation/interaction audit. Public and authenticated workflows use disposable accounts and controlled provider data; no production client emails, live provider syncs, paid AI requests or payment operations are part of this audit.

## Confirmed issues corrected

| Priority | Finding | Result |
| --- | --- | --- |
| High | A stored currency preference or manual selector could show INR outside India; checkout accepted a caller-selected currency. | Pricing and both checkout creation paths use the current edge country. India uses INR; every other/unknown country uses USD. Mismatches stop before provider creation. Existing subscriptions and financial records are not rewritten. |
| High | GA4 API report generation used the client workspace's currency/timezone, which may belong to its Meta ad account. | Preview and generation resolve the GA4 property's own currency and calendar before requesting data. Missing property metadata fails explicitly. CSV reports keep their offline settings. |
| Medium | Saved Light reports opened with a fixed Dark browser appearance. | The generation pipeline saves appearance metadata; browser reports honor the frozen design independently of the viewer's app theme. Legacy render metadata is supported. |
| Medium | Light app text rules leaked into Dark report previews; Daily tables inherited the document's text color. | Report text and surfaces use their own theme scope, including explicit Daily table text. |
| Medium | GA4 browser headings were pale on Light; small Dark comparison/footer copy was low contrast. | Headings and supporting copy use report-scoped readable colors. |
| Medium | GA4's native Light cover omitted the Light flag; dedicated GA4 assets also retained Facebook artwork and a fixed heading that overlapped the title instead of showing the client. | The renderer passes the selected appearance. Dedicated covers use a fitted client headline, Analytics branding and editable native artwork. Regression tests use the actual GA4 assets in both designs. |
| Medium | A slow GA4 preview could overwrite a newer selection or leave the preview loading indefinitely. | Changing configuration cancels the previous request, ignores stale responses, and bounds fetch/body reads with a retryable deadline. |
| Low | Browser timezone aliases such as US/Pacific were discarded when suggesting client defaults. | Equivalent IANA aliases resolve to supported country-specific zones; an unrelated country timezone cannot override the country suggestion. |
| Low | A native table header split PURCHASES across lines. | Long header words fit their real column width while preserving the minimum type size. |
| Low | The template guide called cost per result unavailable when results were zero. | The definition now says it is not calculated when no results were recorded. |

## Calendar and currency rules verified

- New-client location is a suggestion. Existing clients are not rewritten when the user travels or signs in elsewhere.
- Meta API import uses ad-account currency and account-local date windows. Source currency is not an exchange-rate conversion; incompatible client budget context is suppressed rather than relabeled.
- Dashboard/schedule source binding validates its account context. An existing maintenance task uses its explicitly saved timezone.
- Today, Yesterday, Tomorrow, recurring dates, DST gaps/folds, month-end and leap-year boundaries are covered by calendar/model tests.
- GA4 uses the property calendar and monetary units. Search Console uses Pacific reporting dates.
- Regional subscription pricing is separate from report currency: a UK visitor sees USD subscription prices while a new UK client can default to GBP.
- The configured Cloudflare proxy supplies CF-IPCountry. Unknown location defaults to USD; browser country caches and currency preferences cannot override current pricing.

## Validation and limits

The audit includes desktop, tablet and narrow phone layouts; both app themes; import/campaign/objective/metric wizard paths; dashboard saved data, empty and retry states; Compass/Coach recovery; Desk completion; Library copy/history/retry/pagination; and automation configuration. Tables with many columns scroll inside their own section.

The native-template check renders Weekly, Monthly, Comparison, Daily and GA4 PowerPoints in both designs with synthetic data. Package relationships, leftover template tags, text and actual LibreOffice PDF output are inspected. Browser report checks cross both report designs with both viewer themes, public/editor contexts, and 320/390/1440px widths.

Detailed results, counts, screenshots, test logs and deployment references are kept in the task artifact `/workspace/nextreport-theme-audit/Results.md`.

The subsequent [lint maintenance audit](lint-maintenance-audit.md) clears repository lint for maintained application code, tests and scripts. `npm run lint` now rejects warnings as well as errors and runs in CI. Historical Apps Script references remain unchanged and outside application lint.

Use the [live and mobile acceptance checklist](audit-live-acceptance.md) to record the remaining device/provider checks and close the audit.

Direct browsing of nextreport.net is blocked by the execution environment's network policy. Physical iPhone/Android testing, Safari-specific behavior, live Meta/Google consent and data access, actual inbox/payment outcomes and production latency remain live acceptance checks. The local browser checks use Chromium viewport emulation. Deployment confirmation comes from the existing Hostinger activation/readiness workflow.

No database migration is required. No production report files are regenerated or modified by deployment.
