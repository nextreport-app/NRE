# NextReport — final live and mobile acceptance checklist

The latest [launch-readiness review](launch-readiness-review.md) records the code fixes and automated evidence. This checklist records the separate device/provider/operations acceptance needed to close launch approval.

Use this checklist against the deployed release. Automated checks cover the application code and emulated layouts; these checks confirm real devices, provider permissions and delivery. Record the release commit, date, browser/device and Pass/Fail/Pending/N/A for each row. N/A needs a reason and is only appropriate for a feature outside the enabled release scope.

Use a test client, one known campaign, a completed reporting period, and your own inbox. Keep the same date range, account timezone, attribution settings and objective when comparing figures with a provider. Reuse existing legitimate billing records where possible; opening checkout does not require making a purchase.

## 1. Devices and appearance

Run the main journey on iPhone Safari and Android Chrome. If only one device is available, keep the other recorded as Pending. Also check desktop Chrome/Edge or Safari. Repeat the visual checks in Light and Dark.

| Status | Check | Expected result |
| --- | --- | --- |
| Pending | Open Home, Pricing, login/signup, Clients, Account, Reports and each dashboard. | Navigation opens/closes reliably; links reach the intended page; no cut-off controls, unreadable text or unexpected horizontal page scrolling. Light is the default on a fresh visit. |
| Pending | Rotate the phone; open the keyboard; use date pickers, menus and dropdowns. Try browser text enlargement. | Fields and action buttons stay reachable. Sticky wizard actions do not cover the last field or error. Large tables scroll inside their section. |
| Pending | Switch themes, navigate and reload. | The chosen app theme persists. Report appearance follows the report's saved design independently of the app theme. |
| Pending | Tap the CSV walkthrough/deep link, then Play if applicable. | One video loads in the intended section; the page stays usable and the player is not duplicated. |
| Pending | Upload a small PNG/SVG logo from the phone's file picker; remove it and choose another. | The preview loads, removal works, and the saved client shows the intended logo. Invalid/oversized files get a useful error. |

## 2. Account, location and connections

| Status | Check | Expected result |
| --- | --- | --- |
| Pending | Create a disposable account, verify its email, log in, reset its password and try Google sign-in if enabled. | The correct account opens; email links work; failures have a usable retry/return path. No duplicate account or endless loading screen. |
| Pending | Keep the same NextReport account signed in on desktop and phone simultaneously. Connect/refresh a provider on one, then refresh the other. | Both sessions remain usable. Updated connection state appears after refresh. Normal sign-out on one device does not unexpectedly hang the other. |
| Pending | Check Pricing from an India IP and a known non-India IP, using a fresh reload after changing location. | India shows INR; other/unknown countries show USD. Old browser preferences do not change pricing. Existing invoice/subscription currency stays historical. |
| Pending | Start a new client in each tested location. Then inspect an existing client. | Supported country defaults are sensible; the ad-account timezone/currency can be selected. Existing client settings are not silently rewritten by the visitor's location. |
| Pending | Connect Meta Ads and Social Stats through the actual consent flow. Use a real managed Page and its linked professional Instagram account. | Ad accounts load in Meta Ads; Page/Instagram assets load separately in Social Stats. Being able to access an ad account alone is not treated as Page access. A profile name is enough; no unshared email/ID placeholder is shown. |
| Pending | Connect Drive, GA4 and Search Console; select the intended account/property/site. Exercise disconnect/reconnect using a disposable connection. | Consent returns to the intended screen. The correct connection scope is clear; the test connection disconnects without silently switching to a different identity. Do not disconnect a shared customer connection just to run this test. |
| Pending | Remove a disposable Social connection through Meta's Business integrations settings. | The signed deauthorization callback reaches NextReport and removes only that test grant's access. Adjacent management URLs remain private; other users' connections stay intact. |

## 3. Reports, figures and file viewers

| Status | Check | Expected result |
| --- | --- | --- |
| Pending | Use API import or an existing CSV in the phone’s Files app for a small report over a known closed period. Complete Import → Campaigns/objectives → Metrics → Review & Generate. Navigate back, change a selection, and continue. | Selections and dates stay coherent; changed settings affect the preview; busy actions cannot start duplicate work. Optional ad sets and metric choices behave as selected. |
| Pending | Compare spend, result count, cost per result and dates with the same Meta account/export and attribution settings. Check a zero-result campaign. In an isolated Comparison fixture, omit Reach, leave one value blank and supply explicit zeros in separate runs. | Meta account currency/timezone governs source figures. Zero leads remains zero and cost per lead is N/A/not calculated, with clear copy explaining why. No invented leads or currency relabeling. Missing Reach displays as N/A without a numeric trend in browser and PowerPoint. An explicit zero remains zero. Verify both periods, each campaign and account totals. |
| Pending | Check GA4 with a property whose timezone/currency differs from the client's Meta account, if available. | GA4 dates and money follow the property. Its revenue is not relabeled using the Meta account's currency. Search Console ranges use its Pacific reporting calendar. Different platforms need not have identical attribution totals. |
| Pending | Generate/inspect Light and Dark examples. Open the browser link in a signed-out/incognito window, download PPTX, and open it in PowerPoint and Google Slides. | Names, dates, headings, metric cards, charts, tables and final guide are readable. GA4 covers show the client and Analytics artwork, with no Facebook artwork or overlapping headings. No placeholders or broken images. Use newly generated files for template changes. |
| Pending | Spot-check Weekly, Monthly, Comparison and Daily samples; open the browser print/PDF view if used. | The period/type is correct, content is not clipped and links/downloads work. On phones, wide tables remain scrollable inside their panel. |
| Pending | Refresh a completed Daily or Comparison report. Return from review, then open the same completion link in a separate signed-in tab with no saved setup. Repeat for completed Creative and Breakdown reports. | The title, dates and original download survive account settings loading. Each period appears once. Comparison stays read-only. Missing setup restores links without inventing import settings. Standalone reports have no scheduling offer. Reopening never generates a report or uses a credit. |

## 4. Library, maintenance tasks and automation

| Status | Check | Expected result |
| --- | --- | --- |
| Pending | In Report library, expand one client's history; load older reports, search/filter, view and download an older item. | The newest report and older history belong to the correct client. No duplicate/omitted entries when loading another history page. |
| Pending | Use the split View report / link-icon control, especially on Safari. | View opens the intended report. The icon copies the correct URL and shows feedback without navigating away. |
| Pending | Create a maintenance task for Today, Tomorrow and a past date using its selected timezone. Mark a sent task complete. | It appears in the correct bucket; completion records the task once and moves the next due date according to its cadence/local sent date. Completing a task does not itself send an email. |
| Pending | Check automation after a first Weekly report, and separately after a Monthly report. | The call to automate is relevant to the generated type. An existing automation for that scope is recognized rather than repeatedly offering a duplicate. |
| Pending | Create one test automation with known timezone/time and observe one due run, or inspect a recent successful test run. | Exactly one report draft/run is prepared for the intended period; review/send requirements match the selected delivery mode. Its next run is correct; failures are visible and retryable. Disable the test schedule afterward. A new run may consume report credits. |

## 5. Email, Drive, dashboards and assistant

| Status | Check | Expected result |
| --- | --- | --- |
| Pending | Save client recipient defaults, then Review & send one report to your own inbox, including an attachment if desired. | Saved recipients are correct; optional CC/BCC behave as intended; review precedes sending. Repeated taps do not duplicate the send. |
| Pending | Open that email on desktop and phone; Reply; open View report, Slides and the attachment when provided. | Layout is readable; Reply goes to the intended sender; links open the intended report/files. No redundant browser-report link or confusing preservation banner. Check actual arrival, including Spam; provider acceptance alone is not inbox delivery. |
| Pending | Save a test report to Drive and inspect the selected folder, then open the saved copy. | File, client name, dates and destination match the report. No duplicate save from a repeated tap. |
| Pending | Open Meta Ads, Social Stats, GA4 and Search Console with real connected data. Change client/property/Page and date range, then refresh. | The chosen scope stays clear, figures match that source and period, and freshness/empty/error states are truthful. Switching away and back does not freeze navigation. |
| Pending | Ask Compass one question whose answer you can verify from saved data. Check one Content Coach finding and save an experiment. | The correct client/source/evidence period is used. Missing or stale evidence is disclosed; no invented business outcome. The experiment saves once and does not publish social content. |
| Pending | If using Compass daily delivery, observe one briefing to your own inbox at its chosen timezone/time. | One briefing arrives with the correct client/evidence and a sensible next due time. Disable the test delivery afterward if it is not wanted. |
| Pending | Open Leads & revenue, connect a disposable CRM integration, confirm field/stage mapping and sync a known acquisition cohort. Ask Compass to show recorded sales outcomes. | Qualified leads, customers and recorded won value match the mapped milestones and fixed outcome lag. Unmatched records are disclosed. CRM and marketing windows remain separate, missing values stay unknown, and no profit or prior-cohort growth is invented. CRM daily sync stays off until deliberately enabled. |

## 6. Recovery, access and billing

| Status | Check | Expected result |
| --- | --- | --- |
| Pending | Temporarily disable the phone's connection while loading a dashboard/preview, restore it and retry. | A useful error/retry appears; entered form selections survive; controls recover instead of staying stuck. |
| Pending | Use a second disposable NextReport account to open the first account's private client/report-management URL. | Access is denied or redirected appropriately. A public shared report URL still behaves according to its intended sharing access. |
| Pending | Inspect Billing and open/cancel checkout without paying. Compare the selected plan, interval, currency and displayed price. | Correct plan/currency/amount; cancellation does not change access or create duplicate purchases. |
| Pending | Verify an existing legitimate provider transaction against NextReport access/invoice state, or use an isolated test-mode billing environment. | Payment/webhook/subscription state agrees with entitlement and amount. A new live purchase is only appropriate if you actually intend it; checkout appearance alone does not verify settlement. |
| Pending | Submit one test support/contact enquiry if those delivery paths have not been checked. | One confirmation and the expected support-side record/delivery; no repeated submission from a double tap. |

## 7. Operations

| Status | Check | Expected result |
| --- | --- | --- |
| Pending | Review the current VPS service/timer, scheduler heartbeat, private error monitoring and trusted-proxy configuration. | The deployed revision is active and ready; the scheduler is healthy. Nginx overwrites `X-Real-IP` and the app listens on loopback before `NEXTREPORT_TRUST_NGINX` is enabled. No credentials or private logs enter public artifacts. |
| Pending | Review backup freshness, the latest successful isolated restore rehearsal, recovery-key custody and the previous working release. | Recent recoverable backups and a documented rollback are available. Keys have an independent private copy. Any new restore rehearsal uses an isolated database, never production. |

## Closure record

- Release commit:
- Tester / date:
- iPhone / iOS / Safari version:
- Android / Chrome version:
- Desktop browser:
- India / non-India pricing evidence:
- Report IDs and source period/timezone used:
- Automation/daily delivery run IDs and inbox confirmation:
- Billing evidence (reference only, no secrets):
- Open failures or intentionally excluded features:

Attach a screenshot and exact steps for a failure, including device, client, source, timezone and date range. Do not include passwords or access tokens. Close this audit when all enabled in-scope checks pass, any N/A is explained, and no authentication, cross-client access, financial-unit, generation or delivery blocker remains. Later changes should get their own regression check; this record does not certify every future device or dataset.
