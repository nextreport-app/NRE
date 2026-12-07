# Meta Instant Form Leads

**Status: deferred.** Lead downloads have been removed from the Meta Ads dashboard
at the product owner’s request. The implementation below is retained for a later
release; it is not currently exposed in dashboard navigation or campaign cards.
The following workflow documents the deferred implementation.

The Meta Ads dashboard shows **Download form leads** inside each lead campaign's
comparison card, immediately below its performance details. The campaign is fixed
by the surrounding card; select Find available forms and choose an accessible Page
form, then download existing submissions as CSV (Excel compatible). A single form
is selected automatically. Dates default to the last 30 days, with 7/90-day presets
and custom dates. Export timestamps and filtering use UTC. Returning after an
explicit lead connection refreshes that campaign's forms; ordinary tab switches
do not refresh the dashboard. No contact preview or website integration is exposed.

The disabled message reports only that the NextReport feature switch is off; it
does not claim that Meta permissions or Page access have been checked or rejected.

Campaign-to-revenue is removed from performance navigation. Its former route
redirects to Meta Ads, retaining the selected client. Existing CRM storage is
preserved; this change neither deletes connections nor enables CRM sync.

## Enablement

The feature defaults off. Set `META_LEADS_ENABLED=true` only after configuring the
Meta app for the required lead retrieval permissions and validating the integration
with assigned Page lead access. Existing reporting OAuth continues to request only
`ads_read`. The explicit lead-access connection additionally requests
`ads_management`, `business_management`, `pages_manage_ads`, `pages_show_list`, `pages_read_engagement`
and `leads_retrieval`, while retaining `ads_read` for reporting, with rerequest for
previously declined scopes. Callback/token encryption uses the existing selected
client/shared Meta profile flow; no Social app credentials are used or overwritten. A signed lead
connection intent returns to the same client’s Leads section after consent,
without automatically loading submissions.

Every data request checks actual granted permissions. Meta App Review / Advanced
Access, the user's advertising permissions and the Page's Leads Access assignment
can all affect retrieval. Reconnecting alone cannot grant business privileges.
The app's approved permissions, Graph API version, Page lead access and behavior
must be verified against a real assigned test campaign before enabling production
access. Automated checks here use fixtures, not real customer submissions. Lead, form
and creative field/edge names were also checked against Meta’s official Python
Business SDK; this does not verify runtime permissions or filtering behavior.

The official lead retrieval guide is at
https://developers.facebook.com/docs/marketing-api/guides/lead-ads/retrieving/ .
It was not accessible from this development environment; deployment verification
must confirm the current app/API requirements. The feature remains disabled by
default rather than treating mocked API tests as live Meta validation.

## Ownership and matching

The API first authenticates the owner, verifies client ownership and compares the
UI's expected ad account with the current binding. It resolves that client's Meta
profile, refreshes only that connection's credentials and requires a verified,
active account. Campaign ownership is verified directly against Meta `account_id`.

Lead-objective campaigns include website and Instant Form campaigns. The server
reads the selected campaign's ads, derives its Page IDs from creative metadata and
intersects those with Pages available to the resolved token. Forms are listed only
from that intersection. They are Page-owned and may be shared between campaigns;
form names/counts are not presented as campaign lead totals. A Page absent from the
creative metadata or granted Page list is not guessed or selected as a fallback.
Unsupported creative layouts may therefore need Meta's own lead tools.

Before viewing/exporting, the requested form is verified on that authorized Page.
Every returned submission must also match a known campaign ad ID, campaign ID,
form ID and the selected UTC interval; organic and unattributed rows are excluded.
Test-tool submissions lacking campaign attribution are excluded as a consequence.
Submission counts are neither unique people nor qualified leads or customers, and
can differ from attributed Ads performance counts. There is no automatic linkage
to experiment business outcomes or CRM qualification.

## Data handling and exports

Contacts are fetched only on explicit export, never on dashboard mount,
background refresh or metadata loading. No lead table, disk file, server blob,
localStorage or cached snapshot is created. Closing the panel, changing filters or
switching accounts clears displayed contacts and cancels obsolete requests. The
browser's user-requested CSV download is retained by that user, not by NextReport.

Responses and errors use private/no-store/no-cache headers. Tokens stay in server
Authorization headers, with Meta app-secret proof; tokens and provider error text
are never returned to the browser or logged by the new Graph helper. Graph redirects
are rejected and provider pagination URLs are never followed. Only bounded cursors
are reused on a fixed authenticated endpoint. Browse/export writes require JSON
and reject a foreign Origin. Their per-user rate limits are separate.

The view loads at most 100 submissions per provider page. A page can have no matching
rows but still have a next cursor. Exports start at the first provider page and
continue until pagination completes, deduplicating submission IDs. They stop without
a partial attachment if a provider call fails, a cursor repeats, the request exceeds
its deadline, more than 50 provider pages/5,000 matching rows are needed, or the
bounded response/export size is exceeded. Narrow the range and retry. The UI allows
up to 90 recent UTC days; Meta's retention and access may provide fewer records.
Provider pagination is not an atomic historical snapshot.

Exports include campaign/ad/form IDs, UTC submission time and all returned custom
answers. Answer headers are prefixed to avoid metadata collisions. Formula-like
cells and long numeric strings are protected for spreadsheet use (an apostrophe
may be prefixed); phones and IDs should be treated as text on import. Downloaded
personal information should be shared only with authorized recipients.

No ads, campaigns, forms or lead data are modified. No webhook subscription or
outbound lead notification is created. No database migration is needed.

## Troubleshooting access

The feature switch only enables the API; it does not grant Meta access. Before
reading campaign/Page/form data, NextReport checks the connected token's actual
`me/permissions` grants. Missing, declined and expired grants return
`META_LEAD_PERMISSIONS_MISSING` with the exact allowlisted scope names. No Page
access diagnosis is shown for that case: reconnect using the lead-specific link,
approve the requested scopes and retry. If scopes are unavailable in Meta consent,
the app administrator must check app configuration/Advanced Access/App Review.
A successful OAuth redirect alone does not prove those scopes were granted.

If grants are present but Meta rejects a Page/form request, verify the person and
integration's access to the specific Page in Meta Business Settings / Leads Access.
The generic Meta permission error is retained for provider rejections because it
cannot prove which business assignment or app entitlement is missing. Ads Insights
access and the ability to see lead counts do not grant access to contact details.

## Guide reconciliation (May 21, 2026 revision)

The supplied Meta Retrieving Leads guide explicitly requires ads_management,
leads_retrieval, pages_show_list, pages_read_engagement and pages_manage_ads for
full lead and ad-level data, using a Page/User token requested by a person who can
advertise on the ad account and Page. The lead-only OAuth flow now requests and
checks this complete set; ordinary reporting consent stays ads_read only. Our
Graph helper continues to perform GET requests only; requesting a required
management scope does not introduce campaign-writing operations.

NextReport uses Graph Bulk Read on FORM_ID/leads and builds its own CSV. No webhook
is needed for on-demand downloads, so pages_manage_metadata is not requested. The
guide's facebook.com/ads/lead_gen/export_csv URL is a separate export mechanism;
it is not substituted for authenticated Graph retrieval or treated as a permission
bypass. Form reuse requires checking each submission's campaign/ad ownership, as
the existing exporter does. Custom field_data answers are exported; optional
custom-disclaimer checkbox responses are not included in this release.

An Invalid Scopes: leads_retrieval consent failure remains an app configuration
issue to resolve in Meta. Adding the other documented scopes in NextReport cannot
make an unavailable permission valid. Enable the feature only after a successful
real authorized retrieval and suitable app access for the intended users.

## Support-confirmed prerequisites and review

Meta Support additionally specifies business_management and Ads Management
Standard Access. The former is requested and checked by the lead OAuth flow; the
latter is an app-level entitlement to verify in the Meta App Dashboard, not a
string to add to OAuth scopes. Marketing API tier labels shown elsewhere should
not be assumed to establish this entitlement or leads_retrieval approval.

Complete the prerequisite setup, submit leads_retrieval for App Review with an
accurate explanation and screencast, and request user consent once approved for
the intended users. Page/ad account permissions and any customized Leads Access
assignments still apply. Do not represent NextReport as a CRM, claim approval or
promise exports before testing. See meta-leads-app-review-draft.md for submission
text and the existing workflow to demonstrate. Nothing is submitted automatically.
