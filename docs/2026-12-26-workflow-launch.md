# NextReport launch checklist

26 December 2026 · Owner-led pilot

## Decision

Start with five to ten agencies or freelancers who already produce monthly reports. Offer the tested Meta Ads reporting workflow with CSV import available. Run the first setup together. Keep recurring UPI and unverified account connections out of acquisition promises. Increase paid acquisition only after checking onboarding, billing and repeat use.

The production baseline is [6119f947](https://github.com/nextreport-app/NRE/commit/6119f947a76a7ec07d2e4bf5a01e5b0a5eaf8ddb). The new work is on the local branch `feature/monthly-client-report`. It has no production traffic, database changes or live email sends. A local pass is a candidate for a controlled release.

## Already verified live

- [x] **Report access.** Reports start private. The owner can manage the working link separately from emailed copies. Disabling one preserved copy leaves other versions intact. Disabling all links blocks views and downloads while preserving the owner's copies.
- [x] **Version consistency.** Reviewed reports, saved versions, client links and PowerPoints agreed. A later edit did not change an earlier delivery. A conflicting save preserved the unsaved draft and the newer saved version.
- [x] **Dashboard handoff and wizard recovery.** The Meta dashboard retained the selected month. The saved setup required its original source again. It rejected the unrelated CSV and required confirmation of the matching campaign. GA4 and Search Console reports were also checked.
- [x] **Natural calendar run.** On 26 December at 12:30 pm Asia/Kolkata the monthly schedule using Month before last produced one 1–31 October Meta draft. The owner received one draft notice and one approved report, and confirmed the PowerPoint figures. The reviewed report showed 11 leads, ₹264.82 spent and ₹24.07 per lead. The five-slide attachment matched the reviewed version. The link and download were revoked after testing. All three Demo Client schedules were paused at the end.
- [x] **No-data control.** A prior period with no delivery produced one owner notice and no report. Scheduled client delivery still requires approval and a separate Send action.

## Original opportunities by workflow

| # | Area | Current scope | Next acceptance check |
|---|---|---|---|
| 1 | New client | Local. Choose Meta Ads, GA4, Search Console or Social Stats as the first task. Social remains account-wide. | Try a website-only client and a social account. Confirm that neither starts an ad import. |
| 2 | Wizard | Live. Save setup, restore it, reselect the source, check campaign matches and confirm. | Observe whether a pilot user can resume unaided. |
| 3 | Approval queue | Local. Review drafts stays visible in report navigation. The Desk counts drafts awaiting an action across clients. | Check a mix of ready, approved and failed drafts across two clients. |
| 4 | Library | Local. Filter by source and reporting end month independently of creation date. Show the last emailed copy and its link state. | Find a backdated report and distinguish its emailed link from the working link. |
| 5 | Recurring website work | Local first step. GA4 and Search Console tasks open the relevant dashboard and completed period. Delayed data is flagged. An unrelated month cannot complete the task through an email receipt. | Confirm both periods with real properties. Automatic Google draft creation remains open. |
| 6 | Test schedule | Local first step. Check saved Meta settings, dates, account, campaign matches, rows and available metrics for the current day or a past run date. No run, credit or email. | Test historical data and an empty month live. A future date cannot establish future delivery. Verify recipients separately. |
| 7 | Email delivery | Local first step. Verified Resend events show masked recipient or group outcomes in Manage access. Duplicate events cannot trigger another send. | Configure the signing secret and verify events with controlled recipients. Targeted resend and a failure queue remain open. |
| 8 | GA4 | Local. Include top page titles by views on request. Landing-page sessions remain separate. | Compare title totals and PowerPoint output against GA4. |
| 9 | Search Console | Local. Compare matched top pages and queries, gains and losses, low volumes and optional brand filters. | Verify with a fresh property. Top 20 lists are partial. A missing counterpart stays unknown. |
| 10 | Social Stats | Local first step. Choose a profile, client and activity scope, preview the aggregate comparison, save privately and opt in again for the report. | Check profile mapping and grants. Persistent profile assignment and selected-post reports remain open. |
| 11 | Lead quality | Local first step. Add a dated CRM summary of mature, exactly matched campaign outcomes. Unmatched and immature records remain distinct. | Reconcile with one real CRM. Recorded wins do not confirm payment. Standalone ad-report enrichment remains open. |
| 12 | Content Coach | Local first step. Save a completed experiment's result, comparable posts, baseline and owner-written next step. Private notes and captions are excluded. | Review a real completed experiment, including an inconclusive outcome. |
| 13 | Compass | Local first step. Save a source-backed finding, dated evidence, next step and private follow-up date. Historical evidence requires review again. | Verify against a connected source. Free-form answer capture and automatic follow-up reminders remain open. |
| 14 | Team review | Discovery. Approval remains owner-only. | Ask each pilot who prepares, approves and sends. Add client-scoped roles only if separate people need the handoff. Never share owner credentials. |

## Unified monthly client report

1. Open Reports, choose the client and select Unified monthly client report. Choose a completed month and load the saved reports.
2. Pick one eligible version for each of two or three sources from Meta Ads, GA4 and Search Console. Each must cover the same full month. The builder considers the latest ten candidate reports per source. Check the selected data, time zones, reporting dates and any excluded source.
3. Review up to five optional supporting sections individually. Their own observation windows and source dates stay visible. Follow-up dates are private. Keep personal data out of the client-facing finding, recommendation and next step.
4. Review the preview and create a private report. Check the PowerPoint before sharing. Access and sending are separate owner actions. The builder uses saved summaries. It does not automatically refresh providers, attribute conversions across sources or schedule combined deliveries.

## Release checks

- [x] Fresh local PostgreSQL migration chain and existing sample database upgrade with three additive migrations. Schema comparison showed the same two pre-existing differences against the baseline, the Report agency-template deletion rule and equivalent seven-day trial default syntax. No new differences appeared. Review these separately. Avoid an automatic schema reset.
- [x] Production build generated 127 pages. TypeScript, lint and dependency audit passed. The final serial regression ran 720 test files, 6,196 passes and one optional external workbook check skipped. The scheduler and quality scripts passed 22 checks. The deployment migration helpers passed 30 checks.
- [x] A parallel run exposed a missing mock and a queued email assertion. The mock was fixed. The email assertion passed in isolation and in the full serial suite. Shared queue interactions are a possible cause. Recheck it in CI.
- [x] Synthetic browser checks covered 360 and 1280 pixels in light and dark appearance and the Desk at 320 pixels. The builder hid the old period after a date change. The API rejected an unreviewed request and an unknown evidence ID. A three-source, nine-slide report with a Compass section excluded the test private marker and private follow-up date. The owner and guest downloaded identical files. After revocation both guest endpoints returned 404 and the owner retained access.
- [ ] Before publishing, verify a current encrypted backup and isolated restore, review migration history, then apply only the reviewed migrations for the unified platform, report delivery receipts and client evidence. Confirm CI and Hostinger activation for the exact release. Keep existing schedules unchanged.
- [ ] Set up Resend delivery events for `https://nextreport.net/api/email/webhook` using the server-side `RESEND_WEBHOOK_SECRET`. Subscribe to `email.delivered`, `email.delivery_delayed`, `email.failed`, `email.bounced`, `email.suppressed` and `email.complained`. Validate accepted, delivered and failed states with owner-controlled or provider test addresses. A provider delivery event alone does not prove inbox placement.
- [ ] Repeat the new flow with real saved reports for one controlled client. Verify source totals independently, review the attachment, send only to the owner when authorised, test access and revoke the temporary link. Do not switch a client's linked accounts to manufacture a test case.

## Before expanding acquisition

1. Prove onboarding with an ordinary Facebook user who can read an ad account and has no developer, admin or tester role on the NextReport app. Verify consent, account selection, sync and first report. Keep Demo Client connected. Check current business-managed Page permissions separately before marketing that Social workflow.
2. Resolve Razorpay ticket **22551696**, or exclude recurring UPI from the offer and verify the alternative payment path. Two Test Mode UPI renewal attempts failed without a payment record. A successful first payment does not prove a renewal. Verify a successful retry, a single ledger entry and correct expiry. Test Mode e-mandate renewal, immediate cancellation with paid access preserved, and partial and full refunds already passed. Verify a controlled live checkout and webhook before scaling paid sign-ups. A real charge needs separate authorisation.
3. For each pilot, record onboarding success, minutes to first correct report, manual corrections, delivery failures, support time and second reporting cycle completed. Investigate any wrong-client data, wrong period, duplicate send, billing or privacy issue before increasing acquisition spend. Validate who needs reviewer access and whether a scheduled combined draft is worth building.
