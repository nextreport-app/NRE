# NextReport launch-readiness review — 23 December 2026

The audit covers the current NextReport source and controlled browser journeys, followed by fixes, regression checks and the established Hostinger release process. Production is `https://nextreport.net`. Earlier audit documents remain historical evidence; this document records the new pass.

**Code verdict: Ready with conditions.** The local regression, build, lint, type, dependency and controlled-browser gates pass. Exact-commit CI and Hostinger activation must also be confirmed in the release receipt. Physical-device and real-provider acceptance remain required. Use [the live acceptance checklist](audit-live-acceptance.md) to record those outcomes.

## Baseline and scope

The clean starting revision was `9fc26aa1aab907a3c063059beb1d1ed7ce06d705`; its CI and Hostinger activation/readiness workflows succeeded. A new strict lint baseline passed. The fresh baseline suite passed 5,643 tests, with 92 skipped. An isolated local PostgreSQL database then ran all 13 opt-in database suites: **91 passed**. Providers and email/payment transports in those tests are controlled; these are not live deliveries or settlements.

The route inventory contains **55 page files and 155 API route files**. It includes compatibility redirects, admin destinations and deliberately deferred features, which are not all independent customer-facing screens. The complete file/path inventory and browser evidence are in `/workspace/nextreport-launch-audit`.

| Journey | Pages and dependencies inspected | Evidence boundary |
| --- | --- | --- |
| Public website | Home, Pricing, How it works, CSV download/help, metric/objective guides, About, Contact, Demo, Feedback, Refer, legal pages; navigation/footer, SEO/canonicals/sitemap/robots | Built-app browser walkthrough, link checks, metadata tests, public-form fixtures |
| Accounts and onboarding | Signup/login, verification/reset, Google login guards, trial/capacity, first client, logout and concurrent sessions | Browser with disposable accounts; ownership/capacity/reset-token integration tests; real inbox/Google consent pending |
| Clients and connections | Client setup/design/locale, shared versus client Drive, Meta Ads profile/account, separate Social Page/Instagram discovery, GA4 property and GSC site | Source/route/provider-response tests, empty/error browser states; live asset permissions pending |
| Report wizard | Meta API and CSV/XLSX; Weekly/Monthly/Comparison/Daily; campaigns/ad sets, objectives, metrics, periods, preview, generation, restore, download and sharing; separate GA4 report path | Accounting/rendering/wizard regression suites and controlled browser journeys; no paid generation |
| Performance | Meta Ads, Social Stats, GA4, Search Console, optional revenue/CRM evidence | Source/date/unit/isolation tests; built pages and populated/error/retry fixtures; provider parity pending |
| Content Coach and Compass | Evidence selection, freshness/missing data, conversation recovery, experiments, daily briefing settings/queue | Model/route/database tests and browser failure/retry fixtures; actual scheduled inbox delivery pending |
| Reporting | Desk maintenance tasks, Library/latest/history, automated preparation/review/send, recipient defaults | Local PostgreSQL concurrency/delivery tests; browser history/Desk/schedule tests and new reporting recovery fixtures |
| Files and mail | Browser reports, print layouts, both native designs, actual GA4 assets, email HTML/text/CTA/attachments/reply-to | Real renderer → PowerPoint → LibreOffice PDF, package/layout checks, browser appearances and email fixtures; PowerPoint/Slides/mail-client acceptance pending |
| Operations and defensive controls | Ownership, subscription/payment/webhook guards, rate limits, upload/input validation, escaping, leases/idempotency, bounded requests, storage cleanup, deployment/rollback, backup documentation | Source inspection and regression/isolated database/script tests; current VPS backup/timer state pending |

The source review found no new reproduced cross-user data access, financial-unit error or duplicate report-credit/email acceptance in the tested cases. This is bounded evidence, not a guarantee about every dataset or external provider outcome.

## Verified findings and fixes

| Priority | Finding and reproduction | Root cause and correction | Regression evidence |
| --- | --- | --- | --- |
| High | The production dependency scan reported 21 advisory entries: seven critical, nine high and five moderate. These included the CSV/XML parsers and framework, plus transitive CLI tooling; the count is not a claim that all were remotely reachable in this Linux application. | Updated Next/ESLint together to 16.4.6, PapaParse to 5.7.2 and XML parser to 5.12.1. Same-major, scoped overrides patch pinned transitive packages. No new application library or major-version migration. The resulting scan reports zero advisories. | Lockfile/advisory receipt, actual SDK configuration parsing, Prisma generation/status on a local database, full reporting/application/database/build checks and a new CI dependency-audit gate. |
| High | Meta's documented Social deauthorization callback was redirected to login before its signed-request handler ran. A signed-out POST to `/api/social/meta/deauthorize` returned HTTP 307; the same boundary would block Meta's valid removal callback. | Added this exact machine-callback URL to the public proxy paths. Its existing signed-request validation and scoped cleanup remain required; adjacent Social management URLs stay private. | Before-fix built-app reproduction and failing proxy regression; callback/signature, private-neighbor, worker and proxy tests then passed. Real grant removal still needs disposable-provider acceptance. |
| High | Public Contact, Demo and newsletter handlers could repeatedly trigger notification/confirmation emails without a server-side budget. Repeating valid synthetic requests showed no throttling boundary in the handlers. | Added durable, shared limits across the three endpoints: ten submissions per trusted visitor address per 15 minutes, and three per normalized recipient per hour. Rejections occur before storage/email. Added realistic field lengths. Existing trusted-proxy address handling remains authoritative. | Route tests exercise requests across different endpoints and addresses, rejection before side effects, and oversized inputs. No real emails. |
| Medium | Visitor/account names, company text and some support metadata became HTML inside team/confirmation emails. For example, a name containing `<b>…</b>` changed markup. | Shared HTML escaping now keeps public-form, signup, billing and support text as text, including attachment names. Original enquiry text remains stored unchanged. | Notification and public-route tests with markup, quotes and ampersands; existing notification tests. |
| Medium | Contact/Demo/newsletter could send a “received” auto-reply even after both database storage and team delivery failed. | Failure is checked before confirmation. A successfully stored enquiry still succeeds during an email-provider outage. | All three routes tested for both-failed and saved-with-provider-outage outcomes. |
| Medium | A network failure opening the browser report editor left “Loading report…” indefinitely, with an unhandled rejection and no retry. A malformed successful publish response could also show success without confirmation. | Editor reads have cancellation, deadline, error feedback and retry. Publishing retains edits, waits for the response body, and requires the server's successful result and valid publication timestamp. No invented client timestamp. | Before-fix browser reproduction; new editor tests for failed load, retry, malformed and stalled publish bodies, retained edits and confirmed publish. |
| Medium | Stalled requests could indefinitely disable report email, saved recipients, automation linking, scheduled-draft inbox, report management, Drive export and public-form controls. Some Google consent/identity/property/Drive calls were also unbounded. | Applied the existing bounded-request helper, retained immutable email retry intent and user input, cancelled superseded inbox reads, and added Google request deadlines. Writes are never automatically retried by these changes; uncertain Drive saves tell the user to check the existing file. | 32 report recovery browser cases, 12 public-form cases, eight provider-stall tests, existing request/transport/route tests. |
| Medium | Long unbroken business names or references widened report email beyond a phone: a 320px viewport produced 1,071px content. | Fixed table sizing and inline text wrapping. One browser-report CTA and optional Slides/attachment information remain. | Eight rendered email cases at 320/390/768/1440px, including long text and escaped content. No send invoked. |
| Medium | A scheduled report draft updates its browser report and saved PowerPoint together, but the editor said changes were browser-only. | The draft page now passes its existing approval state to the editor. Drafts use “Save changes” and explain that both copies update; manual browser edits retain the live-browser-only wording. No generation or approval behavior changed. | Both editor modes exercised for failed load, retained edits, malformed/stalled responses and confirmed save at phone/desktop widths in both themes; 274 focused component/report tests passed after this final wording correction. |
| Low | The editor's published-success text used pale green in the Light app theme. Newsletter success feedback lacked a status role. | Reused the theme-aware success color and added newsletter status semantics. | Light/Dark editor browser fixtures, public-form retry/success checks and built styles. |

The reporting responsibilities and intentional simplifications are preserved: Desk manages maintenance tasks; Library contains generated history; Automation prepares scheduled reports. Hidden preservation controls stay hidden. Backend immutable delivery/retention records remain. Deferred ad platforms are not enabled. No existing report files, customer settings, historical invoices or currencies are rewritten.

## Currency, calculations and calendars

Reviewed the source-to-output contracts and ran the accounting, objective, reach, period, geo and pricing regression suites. The current rules remain:

- Meta account currency/timezone and GA4 property currency/timezone govern their own reporting. GSC uses its Pacific reporting calendar.
- Source currency is not a conversion. An incompatible client budget is suppressed rather than relabeled.
- Rates use the appropriate numerators/denominators; zero results remain zero and their cost is not calculated. Missing values remain distinct from zero. Audience reach carries the appropriate estimation/overlap qualifications.
- Client location defaults are suggestions; an existing client is not rewritten when the visitor moves.
- Subscription pricing is INR for a current Indian edge country and USD elsewhere/unknown. Stored browser preferences cannot override it; checkout enforces region, plan, interval and amounts server-side.
- Tasks/schedules follow their explicitly saved timezone. Boundary/DST/month-end/leap-year tests remain in the regression suites.

Matching a real Meta export with live API data still requires the same account, attribution settings, objective and completed date window. A synthetic comparison cannot establish provider parity.

## Fresh validation

| Check | Result |
| --- | --- |
| Baseline Vitest | 5,643 passed; 92 skipped |
| Production dependency audit | 21 advisory entries → zero; current registry snapshot, not a blanket security guarantee |
| Complete dependency audit | Zero advisories after compatible development-tool updates; the follow-up nine development entries are also resolved |
| Opt-in local PostgreSQL suites | 91 passed across 13 files; no external provider writes |
| Built-app pages | 330 checks: 33 destinations × 320/390/768/1024/1440px × Light/Dark; no detected error boundary, document overflow, browser exception or missing in-page anchor |
| Updated-framework walkthrough | 132 further checks at 320/1440px × Light/Dark on Next 16.4.6; no detected page/layout/anchor failures; all 57 linked internal destinations passed |
| Supplemental/negative routes | 19 passed, including retired-page redirect, missing/expired-input pages, unsigned callback rejection and neighboring private routes |
| Local concurrent sessions/ownership | Nine checks passed: two usable sessions, six denied cross-user reads, sign-out on one leaves the other usable |
| Report recovery browser | 32 passed; phone/desktop × both themes; no unhandled browser exceptions |
| Meta wizard and lifecycle | 24 report-type/theme/width cases plus 14 lifecycle cases passed; source failure/retry, campaign/objective/metrics, restoration, budget refresh and blob-logo handling; no paid generation |
| Public-form recovery browser | 12 passed; timeout → retained entries → rate-limit feedback → success |
| Rendered email | Eight passed; no phone-width overflow, one browser CTA, correct optional Slides/attachment copy |
| Dashboard fixtures | 18 passed: saved Meta metrics and GA4/GSC failure → retry → empty states; both themes, three widths |
| Client/schedule/Compass/Coach recovery | 28 passed; retained drafts/retry IDs and recoverable briefing/onboarding settings |
| Browser report appearances | 96 passed across report/viewer themes, public/editor contexts and phone/desktop widths; no sampled contrast failure or document overflow |
| Native reports | Ten decks / 66 slides: Weekly, Monthly, Comparison, Daily, GA4 × Light/Dark; actual platform assets; rendered with LibreOffice and visually reviewed |
| Native package/layout | 12 packages including raw GA4 assets; no broken relationships, unfilled generated tags or extracted text outside pages |
| Node/deployment scripts | 40 passed; eight historical domain-cutover tests skipped because they require their separately guarded rehearsal database |
| Final full Vitest | 5,675 passed; 92 skipped across 672 files (659 passing / 13 opt-in files skipped in that run) |
| Final editor/report checks | 274 passed across 59 files after the final draft-editor clarification |
| Final strict lint / TypeScript | Passed; zero ESLint warnings allowed |
| Migration-free production build | Passed with Next 16.4.6; no production migration executed |

The 92 Vitest skips comprise the 91 opt-in database cases, subsequently passed separately on the updated dependencies, and one optional private-workbook reproduction case whose external file was not supplied. Generated workbook/calendar tests pass. Skipped checks are not counted as passing.

Native generation and LibreOffice conversion were repeated after the parser updates: all ten decks / 66 slides passed again. Both contact sheets are pixel-identical to the versions visually reviewed before the dependency update. Dependency/notification/callback/request regression checks are included in CI.

A stale pre-existing local server initially returned application error boundaries despite HTTP 200. That scan was discarded. A fresh server completed the 330 checks above. The browser checker was strengthened to identify error-boundary content as well as HTTP status. Harness selector/fixture mistakes were corrected and failed attempts are retained in task logs; they are not counted as product failures or passes.

## Remaining acceptance and limitations

**Blocked by environment:** direct `nextreport.net` browsing returns the execution network policy's 403. No alternate hostname/IP bypass was attempted. Production confirmation therefore comes from the exact-commit CI/Hostinger activation/readiness workflow, not an independent authenticated production browser session.

**Provider-dependent or not yet independently verified:** actual Meta Page/Instagram visibility with the current login configuration (including the previously reported zero-Pages case), public Google OAuth/Drive/GA4/GSC consent, live source parity, real inbox arrival/Reply-To/attachments, Drive permissions/conversion and one scheduled occurrence. Local mocks establish application handling, not the provider's grant or delivery.

**Device/viewer-dependent:** Chromium viewport emulation is not physical iPhone Safari or Android file-picker/keyboard testing. Native files were reviewed in LibreOffice; PowerPoint desktop, Google Slides and Gmail/Outlook/mobile mail behavior still need acceptance.

**Operations:** code and script safeguards were inspected/tested, but this pass does not independently certify current VPS scheduler/backup freshness, off-server recovery-key custody, production latency/capacity, or a new production restore. Use the admin/host's safe status summary. Never paste credentials or perform a production restore for acceptance.

Confirm the existing trusted-proxy setup before broad traffic: `NEXTREPORT_TRUST_NGINX=true` is appropriate only with a loopback-only app listener and Nginx overwriting `X-Real-IP`. Without explicit trust, requests deliberately share a conservative fallback address budget. The audit does not assume that arbitrary forwarding headers are trustworthy or silently enable proxy trust.

Before broad launch, record these checks against the deployed revision in [audit-live-acceptance.md](audit-live-acceptance.md):

1. One complete report journey on iPhone Safari and Android Chrome, both themes, rotation/keyboard/file picker/text enlargement. No obscured controls or page overflow.
2. Real Meta Ads and Social consent, selecting a known managed Page/linked professional Instagram account; real Drive, GA4 and GSC account selection. Do not treat ad-account access as Page access. Remove a disposable Social grant at Meta and confirm local disconnection; keep customer connections intact.
3. One known closed-period report compared with its source, then opened in browser, PowerPoint and Slides. Check a zero-result campaign and a property with different currency/timezone when available.
4. One reviewed report email to the owner's test inbox, optional attachment, Reply and links on desktop/phone; observe actual arrival, including Spam. Provider acceptance alone is not inbox arrival.
5. One wanted test schedule/Compass briefing occurrence at its saved local time, exactly one preparation/delivery, then disable the test schedule. This may consume normal report credits; it was not triggered by this audit.
6. India/non-India pricing and open/cancel checkout without paying. Verify existing legitimate payment records or an isolated test-mode payment; make no unwanted purchase.
7. Current scheduler/backup/restore status, safe rollback availability and private operational error monitoring. Keep backup media/key outside public artifacts.

## Release and rollback

No migration or new application library is required. Reversible application, dependency, test and documentation changes are included. The release uses main → established CI → Hostinger staging → activation/readiness. Migration safeguards are not bypassed.

Existing dependencies are updated for the verified advisories above. See [the version/override/advisory receipt](audits/launch-dependency-review-2026-12-23.json). The scoped Zod update stays within the installed major version 4; it does not force a Zod 3 consumer onto a different major. Prisma's CLI configuration and PostgreSQL schema-status commands were exercised without applying a production migration. Compatible Vite, TypeScript ESLint, glob and SemVer updates also clear the development-tool findings. The Vite advisory concerned an exposed development server; NextReport production runs Next.js. Advisory coverage changes over time; CI now fails on new high/critical dependency advisories.

Exact release SHA, completed CI/Hostinger run links and representative artifacts are recorded in the task receipt `/workspace/nextreport-launch-audit/Results.md`. Permanent workflow histories are [CI](https://github.com/nextreport-app/NRE/actions/workflows/ci.yml) and [Hostinger](https://github.com/nextreport-app/NRE/actions/workflows/hostinger-deploy.yml). Do not interpret a local test result as production activation.

The previous known-good revision is `9fc26aa1aab907a3c063059beb1d1ed7ce06d705`. The established operator rollback is `python3 /opt/nextreport/ops/activate-release.py --rollback`; see [the deployment guide](../scripts/deploy/hostinger-autodeploy.md). It switches code/configuration and does not undo external actions or database changes. No audit email/payment actions or production database changes need reversal.
