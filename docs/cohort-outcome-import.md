# Cohort outcome CSV imports

Experiment baseline and final-outcome forms accept prepared daily cohort summaries.
This reduces typing for spreadsheet users and supports summaries prepared from
Zoho, GoHighLevel, HubSpot and other CRMs. It is not a direct CRM connection or a
parser for arbitrary raw CRM exports. A later connector can produce this same
cohort contract after field mapping, deduplication and attribution are verified.

## Prepare and apply

Fill the experiment's scope, currency, dates and outcome lag first, then download
its CSV template. Import baseline and test periods separately. Each selected UTC
acquisition day needs exactly one row, including explicit zeros on verified empty
days. The columns are:

`cohort_date,observed_through,maturity_days,currency,scope,leads,qualified,customers,spend,revenue`

Each cohort consists of distinct people/customers acquired on that date, with
outcomes counted only through acquisition date plus the declared lag. For example,
a 7-day cohort acquired November 1 is observed through November 8. Its observation
window must be complete before importing. A current CRM snapshot that gives older
cohorts more time to convert cannot be used as a fixed-lag cohort report. Generate
an appropriately filtered cohort report first.

Use identical qualification, acquisition attribution and revenue definitions for
baseline and test. Associate revenue with the acquisition cohort rather than the
invoice date. Deduplicate people, deals and revenue in the source report before
aggregation; this importer cannot identify duplicate individuals from aggregates.
For ecommerce, customer cohorts can stand alone without fabricated lead counts.
Do not include names, emails, phone numbers or individual customer records.

Preview totals, confirm the cohort assertions, and apply. This replaces form
values, including unknown fields; it never adds to existing totals. Re-importing
the same file therefore does not multiply results. Review the resulting values
and save using the normal experiment action. Imports do not submit automatically.
Changing context after preview blocks applying; changing context after applying
blocks the current form submission until settings are restored, the file is
re-imported, or imported totals are cleared. Unsaved imports are local to the form;
a saved/reopened plan uses the normal aggregate review and validation workflow.

## Validation and privacy

- Exactly the template headers, in any order, and no extra personal-data columns.
- At most 256 KB and 366 rows; complete coverage of the selected period.
- Duplicate and out-of-range cohort days rejected, not silently merged or ignored.
- Scope, currency and lag must match. No automatic currency conversion.
- Each observed-through date equals cohort date plus lag and is before today UTC.
- Plain nonnegative decimal amounts (up to 2 decimal places) and whole counts.
  Formulas, scientific notation, symbols and thousands separators are rejected.
- Existing cohort-consistency and combined-total limits still apply.
- Money sums in integer cents. If any daily field is blank, that entire aggregate
  is unknown rather than a misleading partial sum. A verified zero stays zero.

Raw files are parsed locally in the browser and are neither uploaded nor stored.
Only reviewed aggregate form values are submitted through the existing authenticated
experiment API. File metadata or a successful preview does not prove CRM accuracy,
causality or profitability. The source report and user assertions remain essential.

The importer has no database migration and does not alter locked plans, lag checks,
version checks, ownership checks or outcome assessment rules.
