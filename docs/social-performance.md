# Social Performance

Private dashboard: `/performance/social`. Users can connect managed Facebook Pages and their linked Instagram professional accounts without creating a client workspace. Personal profiles/accounts are not supported. Social grants and storage are separate from Meta Ads; existing Ads credentials and permissions are unchanged.

## Deployment prerequisites

1. Apply the included Prisma migration through the normal deployment migration workflow, then generate Prisma Client. This change does not apply migrations itself.
2. Configure a **separate Meta app** using `SOCIAL_META_APP_ID` and `SOCIAL_META_APP_SECRET`. Set `SOCIAL_META_API_VERSION` (default `v26.0`); optionally set `SOCIAL_META_LOGIN_CONFIG_ID` for Facebook Login for Business. Keep the existing token encryption key configured (`META_TOKEN_ENCRYPTION_KEY`, with existing auth-key fallback).
3. Set the canonical `NEXTAUTH_URL`. Register its `/api/social/meta/callback` as a valid OAuth redirect, `/api/social/meta/deauthorize` as the deauthorization callback, and `/api/social/meta/data-deletion` as the data-deletion callback. Publish `/privacy` and `/data-deletion` in the app settings.
4. Configure Facebook Login and obtain the required App Review/advanced access for `pages_show_list`, `pages_read_engagement`, `read_insights`, `instagram_basic`, and `instagram_manage_insights`. Business verification and account eligibility depend on Meta. Development-mode app roles are not evidence that public access is approved.
5. Before enabling public access, use a real authorized test Page and linked Instagram professional account to verify login, exact-range metric responses, native split availability, content pagination, Stories eligibility, reconnect and signed deletion. No live provider validation or App Review approval is included in automated tests. Current metric availability varies by API version, account, content type, age, privacy thresholds and granted permissions. Recheck Meta's current documentation and dashboard before rollout.

## What the dashboard reads

- Exact current and preceding equal date windows (7, 30 or custom up to 30 completed days); both windows must be within the last 90 days. Reporting dates use Pacific Time with DST-aware boundaries.
- Facebook: views, unique viewers, post engagements, Page actions and new Page likes where supported. Old Page impression metrics are not requested.
- Instagram: views, reach, interactions, profile views, shares and saves where supported. Each metric is fetched independently so an unsupported metric does not erase supported metrics.
- Daily series use native daily values; gaps remain missing. Unique viewers/reach use native range totals and are never summed across days. Organic/Paid filters are enabled only for explicit native splits, never estimated by subtracting Ads data. Many current metrics do not expose these splits.
- Current followers and Facebook Page likes are separate from range activity. Follower history is observed when refreshed, not backfilled or scheduled automatically.
- Content published during selected dates: captions, safe public URLs/thumbnails and available lifetime counters. The selected dates filter publication dates, **not** when lifetime engagement happened. Content is loaded in pages of eight; sort/recommendations apply to loaded content only. Load more may be necessary to reach older dates.
- Stories are active content available now, separate from selected-date content. Historical Stories are not backfilled. Unavailable Stories insights stay missing.
- Optional Instagram country/age/gender breakdowns use Meta's native follower-demographics snapshot and privacy thresholds, separate from the selected comparison dates.
- User-assigned themes support suggestions only with at least three measured posts per theme and comparable platform, format and age bands. Observed associations are explicitly not causal advice. Interest signals are not labelled verified leads or sales.

No messages, conversation content, commenter identities, individual leads or publishing permissions are requested. No content is created or edited on Meta. Theme labels change only local dashboard organization. There are no dashboard data exports or client report templates; professional reporting remains in the reporting wizard.

## Isolation and retention

All private endpoints require a signed-in user, with owned-property resolution on reads and mutations. Refresh also requires verified email and active subscription/trial access. Tokens are encrypted server-side and excluded from browser DTOs. OAuth state and content cursors require authenticated encryption and bind to the user and scope. Provider pagination URLs are never followed. Public content links and images are HTTPS host-allowlisted.

Overview snapshots are cached for one hour; content metric observations for 30 minutes. Refresh bypasses caches subject to per-user rate limits and provider limits. Snapshots/observations older than 90 days are pruned on overview refresh (not a background retention job); connection metadata and user theme labels remain until disconnect/deletion. Refreshing reconnects invalidates cache versions. No live data is sent to AI providers.

**Manage social connections → Disconnect** removes that connection, its Pages, snapshots, observations and themes by database cascade; it does not disconnect Meta Ads or revoke the entire app grant at Meta. Removing this separate app in Meta invokes the signed deauthorization/deletion endpoint to remove associated local social connections. Account deletion cascades social data. Database backup retention follows the site's general deletion policy.

### Business Portfolio Page connections

The normal connection retains the approved Page/Instagram scope set. The explicit
`/api/social/meta/connect?business=1` flow additionally requests `business_management`
to discover business-owned/client Pages. It performs read-only API calls.

Meta must allow this permission in the selected Facebook Login for Business
configuration. Approval of the six basic Social permissions alone does not provide
business access. Obtain the required Advanced Access for public/non-role users;
Standard Access is limited to the app roles/test context permitted by Meta.

A separate configuration can be supplied using
`SOCIAL_META_BUSINESS_LOGIN_CONFIG_ID`, leaving `SOCIAL_META_LOGIN_CONFIG_ID` in
place for the normal connection. If unset, business login uses the saved NextReport configuration
`1892970495387708`, which includes the business permission. The ordinary Page
configuration remains unchanged. No app secret, user token or
Page token should be pasted into the browser or shared in support messages.

The encrypted OAuth state records the requested connection purpose. If Meta omits
`business_management`, NextReport can still accept a usable directly managed
Page with the required Page permissions. If no usable direct Page is available
and the business permission is absent, the business callback rejects the grant
without replacing saved assets. Direct access does not establish portfolio
discovery. The connection check
compares actual token permissions rather than relying on Business Integration UI
toggles, which can show a broader saved authorization than the issued token.
