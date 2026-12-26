# Site speed

Open **Admin → Site speed** at `/admin/performance`. Only verified administrators can see these aggregates. Start with Pricing and GA4 dashboard. GA4 client list is measured separately.

1. Choose a page, period and traffic group. Keep **Live traffic** for customer experience. **Test traffic** separates recognized automation and operational checks.
2. Compare mobile and desktop P75, median and P95 against the previous equal-length window. The current period includes the incomplete UTC day. Fewer than 30 samples per metric and device is an early indication. Compare like-for-like windows and check the sample counts before acting.
3. Select the current receiving release to isolate observations received by the running build. Older browser tabs can submit to a newer receiving build. Filtering by release can leave the previous period empty.
4. Reload the page to see newly arrived measurements. Browser and server counts are independent. Counts are measurements, not unique people.

## Reading the results

- The browser measures TTFB through the first byte over the network, FCP through first content and LCP through the largest visible content. INP measures interaction latency and needs an interaction. CLS is a unitless shift score. The P75 upper limits for a good experience are 800 ms, 1,800 ms, 2,500 ms, 200 ms and 0.1 respectively. These are internal diagnostics, separate from Google's public field dataset.
- The browser uses a viewport under 768 CSS pixels for mobile. Document timings apply to the first loaded page. App Router transitions use a separate timer from navigation start to route commit. GA4 figures ready measures the first mounted summary with data, including saved results. It does not require a new Google fetch. A missing summary has no ready time.
- Long tasks and blocking cover completed observations of the first five seconds. Each task contributes only its duration above 50 ms to blocking. Unsupported browser metrics stay empty. Closing a tab early, navigating away in the app or going offline can prevent final vitals from arriving.
- Successful server responses cover the Node HTTP request through response completion, including streaming. They exclude the reverse proxy, network and browser. Requests are grouped by browser device hints or user-agent family. Identifiable prefetches are excluded. Bots, tests and background requests cannot be perfectly distinguished. Saved data reads and GA4 refresh requests have separate rows.
- High browser TTFB with stable server duration warrants checking network and proxy timing. Rising server duration warrants inspecting application and database work. A slow GA4 refresh with normal saved data reads warrants checking the Google request path. These clocks measure different intervals. Do not subtract the percentiles.

## Collection and safety

The browser uses the existing opt-in preference in **Privacy → Analytics preferences**. Decline, withdrawal, Do Not Track and Global Privacy Control suppress browser submissions. Google Tag Manager and Clarity keep their existing public-only boundaries. The first-party timing endpoint uses credentialless requests without a referrer, validates the origin and allowlist and applies the app's short-lived rate limiter. Browser measurements are untrusted and must never drive billing, entitlements or security decisions.

Operational server timing is independent of browser consent. Aggregate keys contain a UTC date, traffic category, fixed page group, receiving release, device class, metric and numeric upper bound. The existing PostgreSQL UsageBucket store increments counts atomically. No raw events, performance entries, account IDs, campaign data, URLs or user agents go into these counters. The daily cleanup removes expired counters after 28 UTC days. A restart can lose the last five seconds of buffered server measurements. An unavailable store can lose samples without interrupting a page load.

## Release check

Run the monitoring tests with `npx vitest run src/lib/rum src/components/__tests__/site-speed.test.tsx src/app/api/__tests__/site-performance.route.test.ts`. Use a production build for server instrumentation. For a manual check, add `speedCheck=1` to the page query. For example, use `/pricing?speedCheck=1`. This labels the page request and browser readings as test traffic without overriding consent. Separate API calls are classified independently.

In an isolated automated browser, allow analytics, visit pricing at phone and desktop widths, expand an FAQ, wait at least five seconds and navigate away. Verify that test traffic contains browser and server timing, plus exit vitals when supported. Repeat with consent declined and check that no browser timing POST occurs. Use only a controlled workspace to check direct GA4 and a transition from the GA4 client list. Check admin access before reading results. Never send identifiers or real report data to the collector.
