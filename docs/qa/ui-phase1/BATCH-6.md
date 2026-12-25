# NextReport · Batch 6 release review

**Decision** — The local candidate passed the available automated release checks. Production is unchanged. Verify external integrations, device coverage and live deployment before announcing end-to-end readiness.

The review covers the Batch 1–5 work plus these changes on `audit/ui-phase1-d60104ad`. The remote main reference was `d60104ad` during the audit. All browser changes and sample accounts stayed local. The only live checks were read-only public requests.

## Search and content

- **Indexing.** Missing pages had a homepage canonical and contradictory index directives. The final 404 has its own title, one noindex and no canonical. Private pages no longer inherit homepage metadata. Login and signup allow the crawler to see noindex. Authentication, preview protection and private-route restrictions remain. Added response headers to Compass and account entry pages.
- **Domain transition.** Live HEAD checks returned permanent 308 redirects for HTTP, both www hosts, the old bare .in domain, a trailing slash and the legacy download guide. The old domain preserved a test query. Added the bare legacy domain fallback at application level and made hostname matches exact. Checked all three host variants locally with path and query.
- **Sitemap and sitelinks.** Live robots and XML were reachable. All 14 live sitemap pages returned HTML for comparison. The candidate passed XML validation, canonical and metadata checks, internal reachability from Home and public fragment checks. Private and illustrative example pages stay out of the sitemap. Important destinations include pricing, walkthrough, contact and help. No artificial modification dates or sitelink markup. Google decides which sitelinks appear.
- **Relevance.** Home focuses on Meta Ads inputs, output formats and scheduled review. About explains the team, permissions, reporting process, evidence limits and review controls. Metric and objective guides have different page titles. Removed the repeated meta keyword lists and unsupported exact time promises from the main share card and walkthrough. The public copy review found no reason to add keyword repetitions or duplicate landing pages. No public paginated collection was found. Private lists retain their behavior and a pricing query resolves to the clean pricing canonical.
- **Structured data.** Linked WebPage, WebSite, Organization, SoftwareApplication, AboutPage and ContactPage. Starting monthly offers use the same plan catalogue as checkout, with ₹399 and USD 5 visible on Home. Pricing FAQ questions and answers match HTML. Existing breadcrumbs and HowTo were parsed. All 14 H1s were visible with JavaScript disabled. This tests markup, without establishing search feature eligibility.
- **Usability.** Links inside paragraphs now have a persistent underline and scheduled drafts have a named region. The About page links to the metric guide and reporting walkthrough. The header, trial and report workflows retain the existing brand and functionality.

## Public URL matrix

Every row returned 200 on the local build with a single H1, unique title and description, canonical URL and indexable robots policy. Depth counts links from the homepage, including navigation and footer. Description length is diagnostic only.

|Path|Title|Description characters|Depth|Structured data|
|---|---|---:|---:|---|
|/|Meta Ads reporting for agencies — NextReport|149|0|Organization, WebSite, WebPage, SoftwareApplication|
|/how-it-works|How agency reporting works — NextReport|162|1|BreadcrumbList, HowTo|
|/help/download|Meta Ads CSV export guide — NextReport|91|1|—|
|/help/metrics|Meta Ads metrics and formulas — NextReport|148|1|—|
|/help/objectives|How Meta Ads campaign objectives are identified — NextReport|108|1|—|
|/pricing|Plans and pricing — NextReport|151|1|BreadcrumbList, FAQPage|
|/about|About our team and reporting tools — NextReport|143|1|AboutPage|
|/contact|Contact and support — NextReport|132|1|ContactPage|
|/feedback|Product feedback — NextReport|95|1|—|
|/book-demo|Book a demo — NextReport|150|1|—|
|/refer|Refer an agency — NextReport|66|1|—|
|/privacy|Privacy Policy — NextReport|103|1|—|
|/terms|Terms of Service — NextReport|76|1|—|
|/data-deletion|User Data Deletion — NextReport|85|1|—|

## Regression evidence

|Check|Result|
|---|---|
|Production build, static generation, TypeScript, ESLint and whitespace|Passed. Used Next build directly against the local fixture, without a production migration.|
|Vitest|6,008 passed in 694 files. A further 124 tests in 17 opt-in PostgreSQL suites passed against an isolated database. One optional workbook reproduction was unavailable because WORKBOOK_DATE_REPRO_PATH was absent.|
|Node and Python|25 Node tests and 81 Python deployment-script tests passed. Total across the four groups is 6,238. The earlier shared-report metadata assertions were updated for absolute titles and private missing-report responses, then rerun.|
|SEO verifier|29 checks passed. Run `SEO_BASE_URL=http://127.0.0.1:3728 npm run verify:seo` against the isolated production build. The verifier now covers duplicate metadata, homepage reachability, fragments, auth pages and 404 index conflicts.|
|Chromium|47 route entries in light and dark appearances, 94 axe scans with WCAG 2.0 and 2.1 A and AA tags. One H1 and main per final rendered page. Zero flagged violations, uncaught page errors or document overflow over 1 px. Includes redirect destinations.|
|Widths and interactions|516 width probes. All entries checked at 320, 390, 768 and 1280 px. Fourteen selected entries also checked at 360, 820, 1024, 1440 and 1920 px. Keyboard menu checks at 320, 390 and 768 px included opening, Tab, Escape and focus return. Desktop navigation focus checked at 1024 and 1440 px. Twelve intercepted public-form checks passed.|
|Billing display|Active trial, expired trial, Freelancer, Agency, Agency Plus and expired cancellation at 360 and 1440 px. Verified status labels, no horizontal overflow and restoration of the synthetic fixture. No charges.|
|Homepage Lighthouse 13.9.1|One local run per profile. Mobile performance 98, accessibility 100, best practices 96, SEO 100. Desktop performance 100, accessibility 100, best practices 96, SEO 100. Mobile LCP 0.8 s, CLS 0.032, total blocking time 170 ms. Desktop LCP 0.3 s, CLS 0.025, total blocking time 0 ms. The network blocked the YouTube thumbnail on both runs. These lab results cannot establish field INP or actual rankings.|

## Open checks and launch risks

1. Resolve Razorpay UPI renewal recovery under support ticket 22551696 before relying on that payment path. Confirm non-app-role Meta onboarding with an independent approved account. A natural scheduled report with current ad spend still needs confirmation. The prior August replay and natural no-data notice covered different paths.
2. Firefox and WebKit browser downloads were denied by the test network. Check real iOS Safari, Android Chrome and Firefox, keyboard and screen reader use, cookie controls, walkthrough playback and external social, Meta and Google links. Seven external HEAD requests were blocked by the tunnel. GitHub responded. A blocked request provides no evidence of a broken public link.
3. Search Console indexing, canonical selection, migration progress, manual actions, rankings, Bing, GA4 conversion data, independent rich-result validation and field Core Web Vitals were outside this local run. No production analytics or search settings changed. SEO scores are diagnostic, with no guarantee of ranking.

## Release and rollback

- Before merging, recheck main, review the branch diff and run hosted CI after approval. No database migration is introduced by the UI batches. Check deployment prerequisites against the actual target.
- After an approved deployment, verify the served revision and run the public SEO checks against the canonical host. Inspect 404, auth noindex, legacy redirects, sitemap and share image. Test the menu, video, trial, approval, export and sharing controls with a controlled account. Check Search Console and the rich result tools against public URLs only.
- If a release breaks indexing, authentication or reporting, restore the recorded previous known-good release through the normal Hostinger process. Recheck the served revision, public URLs and private guards. Avoid database rollback for these UI changes.
- At 7 days inspect sitemap processing, crawl errors and representative canonicals. At 28 days compare complete periods by landing page, intent and device, including trials and demos. At 90 days assess migration trends, field vitals, qualified conversions and content gaps.

Earlier route-specific evidence is retained in BATCHES-1-2.md and BATCH-3.md through BATCH-5.md.
