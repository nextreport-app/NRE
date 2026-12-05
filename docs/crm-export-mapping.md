# CRM/export outcome mapping

The experiment baseline and final-outcome forms now accept row-level CSV exports
in addition to the existing prepared daily cohort CSV format. Users map their own
column names and classify stage labels. Zoho, GoHighLevel and HubSpot are source
labels, not authenticated connectors or hard-coded stage definitions.

## Data contract

Use one stable CRM acquisition record per lead or acquired customer. Multiple deals,
line items or repeated status snapshots require source-side reconciliation first.
The mapper does not join people by email/name or infer attribution from campaign
names. An exact, user-confirmed campaign/source ID selects the records for this
experiment. Missing and other-campaign attribution are reported separately.

Required fields: stable record ID, acquisition date, campaign/source ID, current
stage and first-won date. Lead funnels also need first-qualified date. Purchase
cohorts may omit lead/qualification counts. Current stage labels are classified as
other, qualified or won, with explicit user confirmation. The first milestone dates
determine timing; current status is not evidence of when conversion happened. An
"other" stage can still count historical qualifications/wins recorded in those
milestone columns. Known future labels can be added to the baseline mapping.

Acquisition dates and milestones use UTC cohort days. ISO timestamps require an
explicit offset and convert to UTC. The user may explicitly choose UTC date/time,
DD/MM/YYYY or MM/DD/YYYY date-only formats. No browser-locale date inference occurs.
Invalid dates, inconsistent milestone order, future milestones, unknown selected
stage labels and missing positive-stage milestones block applying outcomes.

Only milestones through acquisition cohort date plus the declared lag contribute.
The whole selected period must have completed that lag. Users must confirm their
export covers all cohort days and includes complete first-milestone history through
each cutoff. The mapper cannot verify source completeness or detect deleted CRM
records. An old or incomplete snapshot must not be represented as complete data.

## Revenue and spend

Revenue mapping is optional. Without a revenue column the total remains unknown.
A contributing won record with a blank value makes the aggregate unknown rather
than presenting a partial total. Amounts require the experiment currency and plain
nonnegative numbers with at most two decimal places; money sums in cents.

Mapped values must be the amount recorded at the first-won milestone, not current
lifetime value or later recurring revenue. This may be booked value rather than
realized cash revenue. Refunds, multiple currencies, later adjustments and multiple
deals per acquisition record need reconciliation outside this version. No automatic
currency conversion occurs and no profit claim is made.

Ad spend is never summed from CRM records, where repeated costs can multiply it.
Applying or clearing CRM outcomes keeps the form's existing ad spend. Users still
need a verified cost for the same acquisition scope and period.

## Deduplication, preview and saving

Identical mapped records with the same stable ID are counted once even if ignored
contact fields differ. Conflicting mapped values for one ID are quarantined and
block applying; there is no arbitrary "latest row wins" rule. All conflicting IDs
in the file must be resolved before applying. A matched record with no valid stable
ID blocks applying; names/emails/phones are not valid deduplication IDs.

The preview separates duplicate rows, conflicts, unattributed records, other
campaigns, out-of-period records, still-maturing cohorts and matched mature records.
At most the first 20 issue explanations are shown, identified by CSV row number,
without echoing contact values. Totals remain provisional when any blocking issue
exists. No matches does not become an invented zero-outcome cohort.

Applying replaces lead/qualification/customer/value fields while keeping spend;
repeated imports do not add to previous totals. It does not save automatically.
Changing mapping or cohort context after applying blocks the current form save
until restored, re-previewed/applied, or cleared. Switching import methods clears
the previous method's local validation state so obsolete imports do not interfere.
Only normal experiment Save/Complete persists data.

Confirmed baseline mappings are stored with the plan and lock when the experiment
starts. Imported final outcomes must use the same mapping contract; the API checks
campaign ID, currency, record unit, mapped columns, date convention and stage rules.
Legacy/manual entry remains available with the existing cohort assertions. No
mapping or CSV proves source truth, causality or incrementality.

## Persistence and privacy

Raw files/record IDs/contact rows are processed only in browser memory, not uploaded
or persisted. Extra contact fields are ignored; map lifecycle and ID columns, not
personal-data fields. Only reviewed aggregates and mapping definitions (headers,
stage labels and campaign/source ID) are sent to the existing owner/source-scoped
experiment API. No automatic CRM API access, lead download, webhook or message send
is introduced.

Plan JSON gains an optional versioned mapping. Imported final outcomes use a
versioned envelope in the existing outcome text field; legacy flat outcomes remain
readable. No database schema migration is required. A rollback must retain these
new readers: older strict schemas cannot read records containing the new mapping
metadata/envelope. Existing owner/source checks,
rate limits, optimistic version checks, plan locking and lag checks remain active.

## Follow-up

This establishes a shared ingestion contract for later direct CRM adapters. It does
not yet provide an account-wide campaign-to-revenue dashboard, row-level server
ledger, authenticated CRM sync or automatic Meta/GA4 attribution joins. Those require
provider field/history mapping, durable source IDs, deduplication and reconciliation
before automatic performance recommendations can use business outcomes.
