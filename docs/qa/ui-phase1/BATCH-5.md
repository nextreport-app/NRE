# Batch 5 · Performance dashboards and Compass

Baseline `bf307f10`. Local production build, synthetic paid workspace and intercepted data sources. The original Phase 1 matrix preserves the disconnected baseline.

## Changes

- Compass has larger prompts, a retry control on a failed briefing and focus management for follow-up answers.
- Content Coach separates loading, failed reads, no posts and insufficient evidence. Content filters show the matching count and offer a way back to all content.
- Meta Ads has a retry for the account list. Campaign headings and status badges stack on phones.
- Dashboard date controls identify saved data when its dates differ from the selection. Calendar focus can move across month boundaries in the single-month layout. The actions remain accessible when scrolling a short phone screen. Hover and validation colours adapt to dark mode.
- GA4 and Search Console tables have named keyboard entry points. GA4 offers a date action on empty results. Single-metric charts filter out-of-period points. Search Console keeps isolated points visible and distinguishes the two scales with solid and dashed lines.
- Revenue shares the same outcome fields between mobile cards and desktop tables. The desktop campaign column and headers stay visible when scrolling. Filters have a matching count and a reset action. Storage, CSV values and attribution rules are unchanged.

## Local verification

| Surface | Evidence |
| --- | --- |
| Build | Next.js production webpack build, TypeScript, ESLint and diff checks passed. |
| Targeted regression | 732 tests passed in 87 files covering dashboards, date ranges, performance, CRM, Compass, social and Google sources. |
| Responsive baseline and retest | Six routes at 320, 390 and 1440 px in light and dark mode. All 36 final renders had one H1, no detected layout overflow and no violations under the 14 selected axe rules. Initial results included inaccessible scrolling regions on GA4 and revenue and an overflowing Meta heading at 320 px. |
| Interactions | 24 browser cases across charts, calendars, Meta selection and reset, Coach goals and filtering, Compass follow-ups, client lists, retry requests and empty states. Two additional checks covered partial GA4 results with mobile date inputs and keyboard scrolling through device metrics. |
| Workflow regression | 24 cases with the existing reporting growth script at 320, 390, 768 and 1440 px, covering onboarding, Compass and synthetic CRM setup, filtering and CSV download. |
| Links | 20 internal destinations and fragments checked, including client-specific dashboards, the decision journal with Meta configured, Content Coach, client settings, support and report setup. The checks confirmed routes and anchor targets. Live report generation and external destinations were outside this run. |

## Resume

Run `scripts/check-reporting-growth-browser.cjs` with a local build and Chromium for the repeatable CRM and Compass flows. Component regressions include `dashboard-states.test.tsx`, the Search Console trend and UI suites, and the website trend suite. Review screenshots and the one-off local route harness are outside Git in `/workspace/ui-b5`.

Browser checks used Chromium viewport emulation and mocked provider responses. No live access tokens, production data, scheduled delivery, AI requests or provider writes were needed. Results do not establish cross-browser or physical-device support. Batch 6 retains the broader accessibility, device, navigation, account tier, performance and release checks. External Meta onboarding and UPI renewal recovery remain separate.
