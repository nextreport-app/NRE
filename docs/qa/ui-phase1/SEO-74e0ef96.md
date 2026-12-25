# NextReport SEO review · 74e0ef96

## Production and local evidence

**Baseline** · 25 December 2026 UTC · Hostinger release `74e0ef96` · local branch `audit/seo-74e0ef96`. The deployed revision is the comparison baseline. No new release, submission, DNS change, public form or analytics configuration change was made.

### Crawl and rendering

- [x] All 14 sitemap pages returned HTTP 200 HTML, one H1 each, unique titles and descriptions, matching canonical destinations, index/follow and no conflicting X-Robots-Tag. All 13 destinations beyond Home are within one anchor click, including footer navigation. No orphaned sitemap pages, broken internal fragments in the verifier, missing HTML image alt attributes or meta keyword lists surfaced. No pattern of keyword stuffing or duplicated landing pages warranted removal. The 21-row matrix separates eligible URLs from variants and exclusions. Referrers count distinct sitemap pages, excluding self-links.
- [x] One HTTPS XML sitemap, no fabricated lastmod dates, private routes, duplicate entries or pagination. The plain-text robots file advertises the correct sitemap. Login, signup, password recovery, email verification and example workflows expose noindex. Missing pages, including /About and /%61bout, returned 404. The public verifier also checks a missing share. Robots rules limit crawling of admin, API, report links and workspace paths. Robots rules cannot secure data or guarantee removal. Authentication and share access controls remain necessary. Signed-out Compass, Reports, Account and Billing returned 307 to login. The preview robots policy disallows all in source. External staging hosts were not independently crawled.
- [x] Every matching HTTPS nextreport.in sitemap path returned a direct 308 to the corresponding .net URL. Sampled HTTP and www variants also worked, including preservation of a query parameter. One minor extra hop remains for the old alias nextreport.in/download → nextreport.net/download → nextreport.net/help/download. If links or crawler traffic justify it, collapse that specific chain at the edge. Keep the domain and redirects working for at least a year after migration, preferably longer.
- [x] The trailing slash on About redirected to the clean path. Tracking parameters on Pricing and a superfluous page=2 on the metrics guide canonicalized to the clean pages. Public content has no real multi-page listing and no distinct language URLs. Private table controls should remain private. English HTML is appropriate for these URLs. Avoid invented hreflang or pagination.
- [x] HTML and Chromium checks with JS disabled retained main copy and anchors on Home, About, Pricing and How It Works across both builds. The INR starter price appears in the server response. The full app still requires JavaScript. HTML was private/no-store on Home and Pricing with Brotli compression. Sampled hashed JS and CSS returned one-year immutable caching and gzip. Robots was cached for four hours. No mixed HTTP references appeared in the Home or Pricing sample.
- [ ] An extra Python urllib client received HTTP 403 with Cloudflare code 1010, including on robots.txt. Standard Node fetch and Chromium read public content successfully. This is evidence of client-dependent filtering. Check Google's own live inspection and Crawl stats before drawing conclusions about Googlebot. Do not turn off bot protection globally.
- [x] Open Graph titles matched HTML titles across all 14 pages. The shared 1200 × 630 image route, favicon, 32 px icon, logo and sample PowerPoint responded. No web app manifest on Home, which is optional. Preview the actual social crop before running a campaign. External sites that denied automated checks still need normal-browser verification.

### Content and structured data

| Surface | Evidence and local change |
|---|---|
| Home and About | Retain the agency focus, API or CSV inputs, review step, trial terms and sample output. About explains the repetitive work, approval and explicit Send, private Drive default and Beta constraints. Only add named authors, customer results or testimonials with verified permission. |
| How It Works | “How agency reporting works” → “How to create a Meta Ads report for a client”. The visible four steps now supply HowTo data directly. Removed an unsupported two-minute duration and CSV-only import instruction from the markup. |
| CSV guide | “Meta Ads CSV export guide” → “How to export a Meta Ads report to CSV”. Added first and last date and spend checks with links to objective, metric and workflow guidance. |
| Metrics and objectives | “Metric guide” → “Meta Ads metrics and formulas”. The new example separates ₹100 per lead and ₹5 per link click from the same ₹1,000 spend, and explains totals-based rates. Distinct main-content referring pages move from 1 to 4 for metrics and from 0 to 3 for objectives. |
| Pricing, demo and referral | “Plans and pricing” → “Meta Ads reporting plans and pricing”. The demo title names the product task. Referral metadata now describes the actual one-month reward after a first paid month. No billing logic changed. |

The Home graph connects Organization, WebSite, WebPage and SoftwareApplication. Starter offers come from the price configuration in INR and USD. AboutPage and ContactPage identify their subjects. Breadcrumbs are present in data on How It Works and Pricing. All 19 pricing FAQ answers were present in page content. JSON-LD escapes less-than signs. Keep ratings absent without genuine review evidence. Valid markup does not guarantee eligibility or display. Do not budget for FAQ or HowTo rich results. Google's independent validators and the actual social preview were not available here.

### Performance and accessibility

Release-day Lighthouse 13.9.1 on the live homepage, one simulated run per profile. The headline was the LCP element on both. The mobile run used a 412 × 823 viewport.

| Profile | Performance | SEO | Accessibility | Best practices | LCP | CLS | Total blocking time |
|---|---:|---:|---:|---:|---:|---:|---:|
| Mobile | 95 | 100 | 100 | 96 | 0.9 s | 0 | 270 ms |
| Desktop | 100 | 100 | 100 | 96 | 0.5 s | 0.031 | 10 ms |

Mobile transferred approximately 451 kB. Scripts accounted for 205 kB and four fonts for 176 kB. Profile the 215 ms document and 195 ms bundle tasks before adding scripts. Inspect desktop hero layout and font swaps if shifts recur. The environment blocked the YouTube poster and Cloudflare Insights. Real-user p75 goals are LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. Lab blocking time cannot establish field INP.

The same release previously passed 32 public Chromium layout and accessibility checks, plus local signed-in and public coverage over 516 width probes. The new candidate passed 14 additional Chromium axe scans on the seven edited pages in desktop light and mobile dark, with 76 width checks from 320 to 1920 px across the sample. No uncaught page error, flagged WCAG A/AA violation or horizontal overflow over one pixel surfaced. A browser profile initially lacked the Cloud proxy trust store. Reusing the release test profile resolved it. Physical Safari and Android, Firefox, screen readers, video captions and external links still need human checks. Firefox and WebKit installation was blocked by the browser download network.

### Code and handoff

The changes are in src/app/{how-it-works,pricing,book-demo,refer,help/download,help/metrics,help/objectives}/page.tsx and src/lib/seo.ts. Regression checks are in scripts/verify-seo.ts, src/lib/__tests__/seo.test.ts and src/components/__tests__/metric-help-definitions.test.tsx.

- [x] Live baseline and local production build each passed 29 SEO checks. The local verifier additionally compares the HowTo text to HTML. The build compiled and type-checked, generated 126 pages and passed ESLint and whitespace checks.
- [x] 6,238 tests passed. The final run passed 6,008 Vitest tests, plus 124 isolated PostgreSQL, 25 Node and 81 Python checks. One optional workbook fixture was unavailable. An old heading assertion was updated and strengthened with example checks. An intermediate rerun inherited local authentication origins and failed 35 origin-sensitive assertions. Repeating the complete unit suite with the project test environment cleared those failures without changing authentication.
- [ ] After approval, review the diff and current main, run hosted CI and deploy through the normal Hostinger workflow. Confirm the revision, compare the seven changed pages against the candidate and run SEO_BASE_URL=https://nextreport.net npm run verify:seo. Recheck old paths, sitemap, robots, login, a 404, the share image and the mobile menu. If canonical, indexing, auth or reporting behavior regresses, restore the prior known-good app release and repeat the same smoke checks. There is no schema migration.
