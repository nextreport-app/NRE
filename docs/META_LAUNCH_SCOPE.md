# Product launch scope

Updated December 20, 2026.

**Meta Ads reporting is live with manual CSV upload and read-only Meta API sync**, included in the trial and every paid plan. Both sources use the same campaign/objective detection, metric review, calculations, report builders and PPT renderers. See [the launch audit](META_API_LAUNCH_AUDIT.md) and [four-report contracts](FOUR_REPORT_WORKFLOWS.md).

The wizard offers four report choices: Weekly overview, Monthly report (one month or several), Compare two periods, and Daily report (one day or a range). Internal DAILY/HISTORICAL modes remain for compatibility. Quarterly, YTD and Creative report creation remain deferred; existing report history and implementations are preserved.

Google Ads and TikTok Ads reporting remain **coming soon** and hidden from the ads report wizard and connection setup. GA4 and Search Console are independent analytics integrations: their dashboards, client-scoped Google connections and property/site selectors are available. Dashboard snapshot reports use their existing dedicated performance-report workflow. The separate legacy GA4 website-report wizard remains deferred. TikTok connection availability retains the existing India restriction; unknown location is not treated as India.

## Import behavior

New users see both import choices. Returning users see their remembered method in a compact summary with **Change import method**. The preference is per client in this browser; it is not behavioral tracking. Only the chosen import form is expanded. Switching sources clears stale imported data and preserves report settings and the manual-only previous-month preference.

Weekly API import automatically includes the rolling 30-day chart window and any additional selected reporting dates. Monthly, comparison and daily imports use their selected periods. Account currency/timezone remain part of source validation and date calculations, without being added to account-picker labels.

The optional stored previous-month CSV supplement remains manual-only by the owner's earlier instruction. This does not restrict explicitly selected monthly/comparison periods through API.

## Availability and permissions

`isWizardApiSyncVisible()` is true. API sync is enabled by default; `AD_PLATFORM_API_SYNC_ENABLED=false` remains an operational kill switch. No billing IDs, subscription limits, OAuth scopes or encryption keys change. Users require an active trial/subscription and their own connected Meta account. OAuth uses only `ads_read`, with no `ads_management` write permission.

Before public rollout, the owner must confirm Meta's app is in Live mode with the required `ads_read` access approved for external users. Existing successful owner/developer-account connections do not prove external-user eligibility. This Meta dashboard status cannot be verified from repository tests.

Production deployment is separate from this code change. Keep existing Meta credentials and stable token encryption configuration. If the API kill switch is explicitly false in the Hostinger production environment, set it true or remove it before redeploying.

## Breakdown and Creative choices

Meta Import also offers standalone **Breakdown** (Age, Location, Placement or Platform) and **Creative** reports through CSV or API. Each uses one explicit date range and one source; it skips the standard metric-card step. API sources are prepared automatically on Review. Creative CSV reports support metrics without images and optional image uploads by Ad ID; API reports use available images/video posters. The deferred legacy CREATIVE wizard is still disabled. The new choice is carried as owned `reportSelection` metadata through the standard generation job, and persisted with its correct report type/title. See [workflow and source contract](reporting/META_AUDIENCE_AND_CREATIVE_PLAN.md).

## Ads launch and restored analytics dashboards

The ads report wizard, automatic ad-report routines and ad-platform connections
remain Meta-only. Google Ads and TikTok Ads reporting stay deferred.

GA4 Website Traffic and Google Search Console are available in Performance, with
owner-scoped overview/refresh APIs, client connection/property/site settings,
portfolio navigation and the existing dashboard snapshot report builder restored.
Existing grants and stored snapshots are preserved; no migration or new credentials
are introduced. Source-specific auth, subscription, rate-limit, freshness, ownership
and account-binding checks still apply. Login preparation again includes linked
website/search sources through the existing bounded preparation queue.

Google sign-in and Google Drive/Slides exports remain independent. The standalone
legacy website-report wizard is not part of this restoration; dashboard report
links use `/clients/[id]/reports/performance/new`. No provider calls, live emails
or report-generation jobs are invoked during development validation.

## Leads & revenue and reporting activation

The Leads & revenue dashboard is available under Performance at `/performance/revenue`.
It uses the existing read-only HubSpot, Zoho and GoHighLevel contact/lead connectors,
with explicit field/stage mapping and an outcome maturation lag. Deal joins,
profit calculations, currency conversion and automatic budget actions are not implied.
Provider permissions and a known real cohort still require owner acceptance.

Compass now reads sanitized CRM aggregate snapshots alongside marketing sources.
CRM keeps its configured acquisition window (7/30/90 days) and outcome lag; the
7/30-day Compass selection applies to marketing comparisons. Different windows are
shown explicitly. Stale, partial or changed-binding sales evidence is withheld.
No earlier CRM cohort is available, so sales growth is not invented. Daily briefings
remain opt-in and owner-only; no new sends or sync jobs start from viewing a page.

My Clients includes a dismissible first-report guide: create, review/share, then
set the next deadline or automate drafts. Generation and copying a link never count
as a recorded send. The existing backend and schema are reused; no migration or new
provider credentials are required for existing reporting workflows.
