# Meta Ads investigations and decision journal

## Placement and workflow

The **NextReport Investigations** entry sits between account totals and campaign comparisons in the existing Meta Ads dashboard. It starts collapsed. Opening it uses the already applied comparison and selected campaigns; it does not call Meta or consume a report generation credit. Metric display filters do not hide underlying evidence. Choose an explicit outcome family: Meta form leads, website leads, purchases, or link clicks. Missing counts remain missing; different primary campaign goals are never added together.

1. Inspect observed findings. Clicking a finding highlights its supporting campaigns without changing the analysis or decision scope.
2. Inspect campaign counts, gross increases/decreases, traffic diagnostics, and the arithmetic spending/efficiency breakdown. Copy evidence, including dates and limitations, for the existing reporting workflow.
3. After making one change in Meta or a website, record what changed, the hypothesis, a relative outcome-count or cost-per-outcome target. This tool does not edit campaigns. Record aggregate business context, not personal lead information.
4. The server freezes its own source evidence, campaign IDs, outcome family, currency, timezone, decision, and target. Today is the action day in the ad-account timezone. Review starts tomorrow and lasts the same number of days as the baseline. This intentionally excludes the partial action day.
5. Once that window is complete, **Load review window** explicitly changes the dashboard dates and requests its normal Meta sync. Inspect the review preview, then enter learning and save a final review. All saved campaign IDs must be included in the dashboard selection for a preview. Removed or missing source campaigns cannot silently become zero.
6. Final reviews preserve both source snapshots and are read-only. Further changes start a new decision. The journal is paginated and survives reloads/devices. Binding a different Meta account keeps the histories separate.

## Guided result views

**What changed** now starts with goal buttons. Within the dashboard's selected campaigns, Meta form leads, website leads, purchases and link clicks default to campaigns with the matching primary goal. If no campaign has that primary goal but the source reports that explicit event, the view keeps the selected campaigns rather than guessing which one produced it. Unrelated zero-only metric choices are hidden.

The included campaign count and a short grouping note explain the selection without an extra campaign-settings menu. New investigations use this explicit matching-goal scope; saved baselines and final reviews retain their original campaign IDs. Actual missing counts and the source-wide incomplete-data warning still block totals.

The single-campaign view omits the redundant 100% ranking and contribution bar. The expanded workspace has a navy-tinted boundary, accented metric cards and high-contrast actions. Spend/cost comparisons, traffic context and learning questions are open by default, with optional collapse. The separate source-notes accordion and nested formula explanation are removed. The underlying arithmetic, snapshot validation and copied evidence limits remain unchanged. The save-change form has field-completion progress and a live percentage-goal/follow-up preview; it records an actual change rather than making one automatically.


## Calculations and interpretation

For a campaign spending in both periods, write result count as `R = S × E`, with spend `S` and observed results per unit of spend `E`. Its symmetric contribution terms are:

- Spending/allocation: `(S_current − S_previous) × (E_current + E_previous) / 2`.
- Efficiency: `(E_current − E_previous) × (S_current + S_previous) / 2`.

Together they equal the campaign's result-count change. Campaigns with a zero-spend period are separated into an entry/zero-spend term, including late attributed outcomes; they are not automatically called newly launched campaigns. Terms sum to the selected-scope change before display rounding. Allocation between campaigns can matter even when aggregate spend is unchanged. This is arithmetic attribution, not a causal model or a forecast.

Campaign contribution shares use gross increases or gross decreases separately, not net change, which can be close to zero. Scope cost per outcome uses all spend in the selected campaigns and the explicitly selected outcome count; it is not automatically the provider's primary-objective CPL. CPM and link CTR use ratios of sums and explicit link-click counts. Traffic diagnostics do not imply that link clicks caused on-platform form submissions.

An incomplete source or missing campaign counts withholds account-wide totals and decomposition. Findings on known campaign rows disclose partial coverage. A period with fewer than 20 outcomes raises a practical low-volume flag; this is not a significance test. Reviews with that volume flag withhold a target verdict. Undefined/zero denominators remain unavailable.

Before/after reviews do not establish incremental lift. Attribution settings, tracking changes, qualification, customers, competition, seasonal effects and business profitability are not verified by these platform counts. CRM qualification and controlled experiments are not implemented by this release. The older generic experiment/cohort form is not resurfaced.

## Persistence and access

Migration `20261210100000_meta_investigations` adds `PerformanceInvestigation` and cascading owner/client foreign keys. Apply it through the normal deployment migration step before serving the feature. No production migration is run by development verification.

All reads/writes validate the current owner and Meta binding. Writes are same-origin JSON, strictly validated, rate-limited, and accept snapshot identity and campaign IDs—not browser-supplied figures. A client-row share lock keeps source/configuration/snapshot stable while saving. Source freshness, exact timestamp, completed periods and active sync leases are checked. UUID creates are idempotent; conflicting contents are rejected. Reviews compare version/status atomically, lock currency/timezone/window/scope, and recompute the assessment from source evidence. Responses are private/no-store. No email, ad changes or external sharing occurs automatically.

## Verification

- Pure tests: exact reconciliation, allocation with unchanged total spend, offsetting changes, missing versus zero, mixed objectives, weighted traffic, campaign scope, observed finding citations, cost-volume trade-offs, account-local dates, and target direction/low-volume rules.
- Route tests: authorization, source isolation, strict payloads, stale snapshots/leases, idempotency, cursor ownership, immutable baseline, review dates/settings and stale writes.
- `src/lib/investigations/__tests__/workflow.postgres.test.ts` is opt-in. Set `INVESTIGATION_TEST_DATABASE_URL` and `DATABASE_URL` to the **same disposable localhost database**. It verifies concurrent retries, one final review, persistence, source separation and cascading deletion. It refuses other hosts or mismatched URLs.
- Browser checks: collapsed entry, source-missing/stale/empty states, finding-to-evidence highlighting, keyboard tab navigation, form/save/reload, date-window loading, review preview and immutable final learning, at 390px/1440px in light/dark themes.

### Flexible follow-up and in-app reminders
New changes can save 1–31 complete observation days, independently of the dashboard's starting window. The form accepts a duration or review date: observation starts tomorrow in the saved account timezone; review opens after the last complete observation day. Existing records retain their saved dates. API retries cannot silently change the saved window or reminder preference.

Volume targets compare outcomes per day across the frozen starting window and follow-up; cost targets still compare cost per outcome. Windows under three days show an early signal without a target verdict, alongside the existing minimum-volume guard. These comparisons do not establish causation.

The optional notification-bell reminder is enabled by default for new changes and appears only once the saved account-local window has completed. It persists while observing and disappears after the final review. Owner and current connected-source checks apply; reminder links open My changes. The feed refreshes on focus and every minute in the existing header. No email is sent, no background data is fetched, and no verdict is fabricated before the user loads fresh results. No database migration or cron setup is required.
