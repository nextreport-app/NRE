# Experiment outcomes

This adds persistent, owner-scoped experiments to the decision panels in Meta Ads,
GA4, Search Console and Social. It does not launch campaigns or claim to infer
business outcomes from platform conversions.

## Workflow

1. Choose **Plan an experiment** on a current recommendation. Confirm the exact
   campaign/page/audience scope, one change, success metric and relative target.
2. Define the acquisition cohort, qualification and revenue rules, attribution,
   ledger/CRM source, currency and outcome maturation. Enter verified baseline
   aggregates, leaving unknown values blank. Purchase cohorts can supply customers
   without inventing leads. A [cohort CSV import](cohort-outcome-import.md) can
   prepare these aggregates locally before review and saving. A
   [CRM export mapper](crm-export-mapping.md) also supports row-level exports with
   explicit campaign IDs and first lifecycle milestone dates.
3. Save a plan. Dates use UTC calendar days: the baseline is complete, windows are
   equal and non-overlapping, and each window is at most 366 days.
4. Revise while planned; mark started on the planned start date. Starting locks the
   plan and baseline. The user makes the actual change in their marketing tools.
5. Stop with a reason, or record final outcomes once test days and the declared
   maturation lag have finished. Confirm the same cohort definition, attribution,
   currency and equal maturation time, and record learning/context. Final records
   are immutable; review figures before submitting.

## Interpretation

The primary metric is qualified-lead rate, cost per qualified lead, customer win
rate, cost per customer, or revenue/spend. Baseline and test metrics use only
user-entered business aggregates. Native platform conversions are not combined
with CRM records. This is not an automatic CRM integration or identity join.

Qualified leads cannot exceed leads. Customers cannot exceed supplied qualified
leads or leads. Denominators must exceed zero. A zero primary baseline has no
usable relative comparison. Screening floors are explicitly practical, not a
statistical test: 20 leads plus 5 qualified for lead metrics; 20 qualified plus 5
customers for win rate; 5 customers for cost/customer or revenue/spend. Outcome
volume/revenue drops and differing weekday mixes are flagged separately. A target
met is an observed before/after result, not causation or proof of profitability.
The source, cohort rules and data accuracy are user assertions, not verified CRM
facts. No automatic scaling or notification is triggered.

## Persistence and safety

`PerformanceExperiment` belongs to a user and either an owned client or an owned
social property. The API verifies the current Meta/GA4/GSC binding, or owned social
connection and platform/mode, on every read/write. Data is private and not cached.
Provider/source history remains separate across date filters and devices. History
is paginated in batches of 100 with owner/source-checked cursors. Removing
the client, social property or owner cascades the corresponding records. Rebinding
a client hides the previous source history until that source is bound again.

Creates use a UUID and INSERT ON CONFLICT DO NOTHING, then an owner/source-scoped
read, so concurrent or retried saves do not duplicate or rewrite plans. A reused
UUID with different content returns a conflict. Updates compare owner, source,
version and status atomically; stale edits return 409. Writes are rate-limited.
Only aggregates should be entered; the UI asks users to omit personal details.

Migration `20261205090000_performance_experiments` is additive. It has been tested
against disposable local PostgreSQL with the full migration chain. It must be
applied by the normal deployment process before the new API is used; development
checks do not apply it to a production database.

## Verification

Pure validation/assessment tests cover cohort consistency, directions, thresholds,
zero/missing values, real dates, equal windows and trade-offs. Mocked route tests
cover ownership, source changes, immutability, state transitions, lag and stale
updates. The opt-in PostgreSQL workflow verifies concurrent create/start, final
outcomes, reload and cascade deletion. Run it only with a disposable localhost
`EXPERIMENT_TEST_DATABASE_URL` also selected as `DATABASE_URL`.

Follow-up work: authenticated CRM connectors with deduplication, cohort maturation
and currency handling; controlled experiment design and business-outcome imports.
A raw before/after comparison must not be promoted to causal or incremental lift.
