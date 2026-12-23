# Wizard and dashboard action performance

This change shortens work done after Sync, Analyze, the wizard's Continue buttons,
Generate, and dashboard date-range updates. No database migration is needed.

## Changes

- Parse an uploaded CSV or workbook once during Analyze, then map its existing
  headers and rows. Preserve file limits, platform checks and all source rows.
- Reuse a validated upload's immutable source text within the current preview or
  generation request. This avoids downloading the same private blob twice. Each
  request still loads its own source and checks ownership, version and expiry;
  there is no shared private-data cache.
- Download the next wizard screen's JavaScript during the current action, keeping
  the initial import screen small.
- Select approved AI commentary actions in batches of up to eight slides, with
  at most two provider requests active. Validate each selection against that
  slide's own facts and allowed actions. The report engine still writes every
  figure, summary and observation. If providers are unavailable, stop retrying
  additional batches and use factual default commentary.
- Keep bounded request slots occupied for Meta ad-set settings, GA4, Search
  Console and social metrics. Their existing maximum request concurrency remains
  four, five, three and six respectively. Drain active work before propagating
  a failure so a retry cannot overlap abandoned provider requests.
- Save Meta comparison settings and refresh the data in one HTTP request when
  explicitly requested. Do not refresh an unrelated monthly budget during a
  date-range change. Existing save-only API callers keep their behavior.
- Reuse the authoritative post-update overview read on GA4 and Search Console,
  instead of immediately fetching it again. Preserve source and range guards.
- Write social content observations with a four-write limit and run independent
  retention cleanup operations together.

## Measurements and limits

Controlled comparisons use synthetic data and mocked providers, not production
account traffic. A 20-slide report needed three AI requests instead of 20, with
identical validated commentary for the supplied approved choices. A 50,000-row,
3.22 MB synthetic CSV had a local median parsing time of 202 ms instead of 326 ms
over five measured runs after warmup. This is parsing CPU time, not total upload
or Analyze latency.

Variable-latency fixtures confirm that Meta and GA4 scheduling can finish sooner
without increasing request counts or concurrency. Search Console and social
fixtures with equal or dominant request times can finish in the same time; their
actual benefit depends on provider response times. Meta, Google, storage, AI and
background worker latency still affect the total wait. These are not claims of
fixed production speedups.

## Verification

- Full suite: 5,735 Vitest tests and 25 Node script tests passed; optional tests
  requiring separate services remain skipped.
- Repository lint, TypeScript and migration-free production build passed.
- Tests cover request limits, ordered results, failure draining, single physical
  CSV parsing, immutable source reuse, ownership/expiry/fingerprint validation,
  combined Meta updates, independent commentary actions and provider fallback.
- Browser checks: 24 API-sync/retry/wizard paths across four report types;
  24 dashboard date-change paths across all four providers; and four complete
  CSV-to-Generate paths through the built Next.js application. Both themes and
  phone/desktop widths passed without JavaScript errors or horizontal overflow.
  Dashboard failures and retries also passed in both themes at 320 px. No real
  client emails, payments or paid generation were used.

Live authenticated provider latency cannot be measured in this environment;
production access to nextreport.net is restricted by its network policy. Shipping
must still confirm CI and Hostinger activation for the exact commit.
