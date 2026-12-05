# Direct CRM sync and campaign outcomes

Open Performance → Campaign-to-revenue and select a client. This first release reads existing contact/lead lifecycle properties from one CRM source per client. It does not write back to the CRM, create audiences, change campaigns, or join deals/opportunities to contacts. Reported won value is the amount recorded at first win, not cash collected, profit or proof that advertising caused a sale.

## Connect and map

- HubSpot: use a private app access token with contact and contact property/schema read access. Data comes from CRM v3 contact objects and contact property metadata.
- Zoho: select the correct regional data center and provide a self-client OAuth client ID, client secret and refresh token with `ZohoCRM.modules.leads.READ` and `ZohoCRM.settings.fields.READ`. Reads include converted Leads; regional hosts are allowlisted.
- GoHighLevel: provide a location-scoped private integration token and the exact location ID, with `contacts.readonly` and `locations/customFields.readonly`. This connector reads location contacts and custom fields.

Use least-privilege credentials for the intended client/account. Connection verifies metadata access; the first sync also verifies contact/lead access. This is a credential-based connection, not an OAuth marketplace installation flow.

Map the original acquisition campaign ID, lifecycle stage, first qualification and first win timestamps, and optionally first-win value and its currency. Every stage, including blank stage, must have an explicit classification. The source must maintain one stable acquisition record per lead/customer and complete first milestone history. Current stage alone cannot recreate that history. Populate suitable native/custom CRM properties before using the report if they are absent. For Meta attribution, capture the actual numeric campaign ID at acquisition; campaign names, email addresses and inferred matches are not accepted.

Choose 7/30/90 completed acquisition days and a fixed outcome maturation lag. Date-only properties are interpreted as calendar dates; timestamps are converted to the client's reporting timezone. A declared fixed currency requires confirmation that values already use the report currency. There is no automatic currency conversion.

## Meaning of the report

The report groups CRM acquisition cohorts by campaign ID and shows qualified leads, won customers and recorded first-win value within the fixed maturation window. Recent cohorts still maturing are counted separately and excluded from outcome ratios. Exact duplicate records count once; conflicting duplicates or invalid mature lifecycle data fail the whole sync.

Meta spend is fetched for the mature acquisition dates, using the client's saved Meta account. Campaign IDs, account, currency, timezone and complete spend pagination are verified before computing cost per qualified lead, cost per won customer and recorded won value per ad spend. Unattributed CRM records, IDs absent from the Meta account, and Meta spend without CRM records remain separate. Missing CRM records mean unknown outcomes, not zero sales. A Meta failure can still save valid CRM outcomes, with all costs withheld.

These are source-reported cohort comparisons, not causal attribution. They do not deduplicate people across CRMs, account for multiple acquisitions, reconcile refunds/recurring revenue, or combine GA4/Meta attribution models.

## Storage, concurrency and operations

Credentials are encrypted at rest using the existing AES-GCM token protection and bound to owner/client/provider. Keep the application's token encryption secret stable and available; encrypted credentials are never returned to the browser. Only field metadata, confirmed mapping and aggregate snapshots are persisted. Raw contact names, emails, phone numbers, contact IDs and row-level records are not saved by this feature. Only explicitly mapped business properties are projected in memory during sync.

Owner-scoped APIs, mapping revisions and an expiring database lease prevent overlapping syncs and older workers overwriting a changed/disconnected source. A failed/incomplete CRM read preserves the last successful report and marks it saved/stale. Changing the client's Meta account, timezone or currency hides incompatible saved data. Reconnecting or refreshing field choices resets mapping/report and disables automatic attempts. Disconnect removes stored credentials/settings/report, without deleting anything in the CRM.

Each read is bounded to 10,000 records, 10 MB projected data, bounded responses/pages and request deadlines. Accounts over the limit fail without publishing partial totals; use the existing filtered CSV mapper for those sources. The rolling date selection does not reduce the initial provider scan in this release. Snapshots over 26 hours old are shown as saved data.

Automatic sync is off by default. Opt-in sources enter a daily cron queue (`/api/cron/crm-sync`, CRON_SECRET bearer). A run examines up to ten eligible sources, attempts sequential work within its time budget, and leaves remaining work for later/manual sync. This is not a guarantee of daily refresh for every client. Keep queue capacity/failure rates under observation before enabling it widely. No new CRM alert emails are sent by this release.

## Validation and rollout

Automated fixtures exercise all three provider adapters, pagination, scope/errors, regional endpoints, exact campaign matching, calendar/currency safeguards, authentication and version conflicts. Disposable PostgreSQL tests exercise real migrations, encryption persistence, owner isolation, sync leases, reconnect races, failure retention and cascade deletion. Browser checks exercise mapping/confirmation, saved reports, failure state and client switching at desktop/mobile widths and both themes.

A real authorized HubSpot, Zoho and GHL account still needs a live smoke test before broad rollout. Verify actual property definitions, scope grants, completeness of converted/archived records for the customer's workflow, captured acquisition IDs, and first milestone/value semantics against a known CRM export. Production migrations and connections are not run as part of this PR. Meta permission/review requirements still apply.
