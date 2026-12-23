# Reporting workflow and evidence release

This release follows the agency use case: create a client-ready Meta report, share it after review, remember the next deadline, and explain performance using evidence.

## What changed

- The public hero now says: “Create client-ready Meta Ads reports, keep reporting deadlines under control, and explain performance with evidence.”
- My Clients has a dismissible, three-step guide for a verified account: create a report, review/share it, and set the next deadline or automate drafts. Approval-pending drafts do not complete generation. An email accepted by the provider or an existing manually recorded send can complete the sharing milestone; copying a link cannot. This is a workflow milestone, not confirmation of inbox arrival. The guide disappears after all three steps or successful dismissal. It reuses the account's existing dismissal field.
- Compass findings explain what changed, why it matters and the next action. CRM findings say “Recorded outcomes” because no earlier cohort exists. Earlier replies collapse behind their questions, keeping the latest answer easy to find on a phone. Every represented source retains a next action; neutral spending observations cannot crowd out higher-priority campaign signals.
- Performance includes Leads & revenue. The existing read-only HubSpot, Zoho and GoHighLevel contact/lead workflow is accessible: connect, map fields/stages, confirm cohort definitions, then sync. Daily sync remains opt-in. CSV outcome export keeps its source metadata and formula protections.
- Compass includes saved aggregate CRM evidence. It never fetches contacts or starts a provider sync when answering. Field mapping, account, currency, timezone, source version, date window, outcome lag, freshness and numeric validity are checked first. Provider credentials, raw snapshots and individual contact records are not returned by Compass.
- CRM keeps its own configured 7/30/90-day acquisition window and outcome lag. Compass's marketing comparison remains 7/30 days. Different windows are disclosed; CRM outcomes are never added to Meta outcomes or used to invent a shared funnel or prior-period growth.
- CRM freshness now requires the current source-local calendar window, not just a recent timestamp. The browser rechecks it as its clock advances. Unknown counts/revenue stay unknown, zero stays zero, and partial campaign subsets cannot become a complete revenue total.
- Owner-only daily Compass email and copied briefings include the same explanations. New daily deliveries are not enabled automatically.

Recorded CRM won value can be booked value rather than collected cash. Counts represent mapped available acquisition records, not profit, incremental sales or deduplicated people across sources. Deal/opportunity joins are not implied by a contact/lead connection.

## Data and rollout

No migration, new dependency, pricing/credit change, new provider scope, automatic ad action or bulk rewrite is included. Existing shared reports and generated files are not regenerated. Google Ads, TikTok Ads and the legacy website wizard remain deferred. The existing CRM connectors and storage are reused.

## Validation and evidence

Local validation passed: 5,709 tests (92 default skips), two separately enabled CRM database cases, strict ESLint, TypeScript and a migration-free production build. All 24 controlled browser workflows and 64 built-app page checks passed across both themes and phone/tablet/desktop widths. Exact-commit CI/deployment results and screenshots are recorded in `/workspace/nextreport-growth-release/Results.md`. The maintained browser checker is `scripts/check-reporting-growth-browser.cjs`. Its requests and data are synthetic: guide failure/retry, CRM connect/map/sync/export/client switching, and source-backed Compass answers are exercised at 320/390/768/1440px in both themes. It blocks all external provider requests.

Use the existing isolated PostgreSQL test database for CRM persistence/lease tests. Use the direct migration-free Next build for application validation; never run `npm run build` against production for an audit.

## Owner acceptance

1. In My Clients, follow one new test client's guide. Generate, review/share, then save a deadline or draft automation. Refresh and verify the milestones. Try Hide guide; existing wizard and Report Desk behavior must remain intact.
2. In Performance → Leads & revenue, connect one authorized test CRM integration. Confirm campaign ID capture, first-qualified/first-won dates, won value currency and stage definitions before syncing a known cohort. Verify the counts and source-local dates against that CRM. Other providers still need their own live permission acceptance before claiming all connectors have been verified live.
3. In Compass, ask “Show recorded sales outcomes.” Check that counts match the same saved cohort, its window/lag are disclosed, and no growth percentage, profit or cash claim is invented. An outdated or changed-binding snapshot must prompt a refresh rather than supply advice.
4. If already opting into owner daily briefings, check one wanted briefing's source evidence and links in a real inbox. Do not send real client emails or enable delivery merely to validate this release.
5. Repeat the guide, CRM form/table and Compass checks on a physical phone in both themes. Chromium emulation is not physical iPhone/Safari acceptance.

Production `nextreport.net` remains blocked by this execution environment's network policy. Confirm the exact-SHA Hostinger activation/readiness gate; real provider authorization and actual inbox arrival remain separate owner acceptance.
