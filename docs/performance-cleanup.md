# Performance cleanup

Baseline: `11015bb799bd84f35969a455bbf14fd4c5351116`. No dependency or database schema changes.

## Verified loading changes

| Page | JavaScript transferred before → after | Reduction | JavaScript loaded before → after |
| --- | ---: | ---: | ---: |
| Home | 225.3 → 202.8 kB | 10.0% | 742.4 → 661.0 kB |
| Login | 232.6 → 173.3 kB | 25.5% | 764.4 → 564.4 kB |
| Clients | 266.3 → 222.0 kB | 16.6% | 876.0 → 733.6 kB |
| Wizard | 332.2 → 306.0 kB | 7.9% | 1108.2 → 1031.7 kB |

These are actual browser resource sizes, including initially downloaded prefetch assets. Mobile and desktop loaded the same JavaScript totals. Modern-browser polyfills that were not requested are excluded.

The desktop login layout shift score fell from 0.306 to 0 in the three comparison runs. Login, forgot-password and reset-password now reserve their form area while URL-dependent fields load.

## What changed

- Separate homepage/pricing translations from the shared navigation and workspace copy. Keep every supported locale and the existing English fallback.
- Move enquiry subjects into a small data module. The homepage no longer imports the contact validation schema merely to read a label; server validation and the full contact form keep their validation.
- Give the shared 404 view its own client entry. This prevents its server reference to Next Link from pulling the homepage chunk graph into login and client-list documents. The view remains server-rendered and keeps its HTTP 404 response.
- Disable automatic prefetch for footer, auth information and workspace Home links. Primary reporting navigation still uses normal Next navigation and prefetch.
- Remove the global dashboard warmup and its unused preparation helpers. Each dashboard keeps its own initial load, refresh controls and owner-scoped cache. Opening another private page no longer queries every client for a warmup that will not run. Opening a dashboard no longer prepares other sources, the wrong first client or hidden Meta analyses.
- Preload client provider connections with the owned client list. Reuse the existing credential resolution rules to avoid one extra database query per configured client. Damaged grants stay disconnected; foreign shared profiles and other clients' rows are rejected. Only sanitized card summaries reach the browser.
- Add a 100-client regression check to CI, including badge correctness, query scope and credential redaction.
- Fix the existing localized hero: English accent fragments no longer override a translated headline. Keep the approved English text and trial CTA; add rendered-headline checks for all 12 languages.

## Measurement boundaries

A production-mode Next build was measured against a disposable local database and synthetic accounts. The main comparison uses three fresh-context navigations per page/profile with browser caching disabled. Eight additional cold navigations confirmed the final build after the localized-headline fix; the table uses those final JavaScript sizes. Mobile: 390 × 844, 4× CPU throttling, 150 ms latency, 1.6 Mbps download. Desktop: 1440 × 1000, 1× CPU, 40 ms latency, 10 Mbps download. External origins and mutating non-auth requests were blocked. An incomplete navigation was retained separately and rerun after adding an explicit load/ready check.

Paint and CPU timings varied in the shared runtime; several final paint samples were slower. The evidence supports smaller downloads, fewer unnecessary requests/queries and the login layout fix. It does not establish a uniform wall-clock speedup or production Core Web Vitals. Do not describe these payload reductions as an equivalent percentage reduction in load time.

The environment blocks direct access to nextreport.net. Production activation and its built-in public smoke checks must be confirmed through the pinned Hostinger workflow; authenticated walkthroughs run against the local production build. No alternate hostname or direct IP was used to bypass that restriction.

Full measurement scripts, raw before/after results and screenshots are in `/workspace/nextreport-performance/` for this session.

## Validation

- The full Vitest run passed 5,696 tests and exposed 13 failures in six older fixtures that omitted the database-required client ID. After correcting those fixtures, all 122 tests in the affected suites passed, including every failure. The remaining 92 tests require opt-in services and were skipped.
- All 12 rendered-headline locale checks and 22 contact-validation checks passed. All 25 Node script tests passed.
- Repository lint, focused lint after the final edits, TypeScript and the migration-free production build passed.
- 152 built-page checks passed at 320, 390, 768 and 1440 pixels in Light and Dark. These cover public/auth pages, 404, clients, the wizard, four dashboards, Compass, Report Desk, library, automation, account, billing and pricing. Dashboard data loaded successfully without unrelated source requests.
- Five browser locale/theme checks passed across Home and pricing. Real clicks through clients → wizard → Home → clients → footer privacy → Back passed at 390 and 1440 pixels without JavaScript or missing-chunk errors.
- Provider and paid operations were mocked or blocked. No real client emails, report generations, payment operations or production migrations were invoked.
