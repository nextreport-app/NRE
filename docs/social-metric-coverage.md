# Social dashboard metric review

The dashboard is a supported subset of Meta insights, not an exhaustive copy of Facebook/Instagram's native tools. A metric must be supported for the node/content type, API version and granted permissions before it is useful to display. Unavailable data stays null, not zero. Some metrics in native apps are not exposed through the API.

## Current coverage

| Area | Facebook | Instagram |
| --- | --- | --- |
| Selected vs previous dates | Page media views, unique range viewers where supplied, post engagements, Page actions, new Page likes | Views, unique range reach, interactions, profile views and profile link taps where supported, likes, comments, shares, saves |
| Current audience | Followers, Page likes, recorded follower observations | Followers, recorded follower observations |
| Content lifetime counters | Views, viewers, reactions, comments, shares, all-type post clicks and optional named link clicks; interactions only when native inputs support them | Views, reach, likes, comments, interactions, shares, saves, optional native per-post follows/profile visits |
| Active Stories | Provider-supported counters for active Stories | Provider-supported counters plus optional native replies (added in this change) |

Daily series appear only when Meta returns daily points. Unique reach/viewer range totals are never reconstructed by summing daily unique counts. Selected content dates mean publication dates; the content counters are lifetime observations, not engagement earned only in that date window. Replies are an aggregate metric, not access to private reply messages.

The confusing demographic breakdown has been removed from the dashboard. Its existing API implementation is retained, without a visible panel or automatic demographic requests. Unsupported organic/paid controls and empty daily-series notices are hidden.

## Valuable next candidates

Meta's first-party SDK lists the content metrics in the first three groups below. They are worth validating with real account/content fixtures; native account growth would also be useful if available:

- Reel average watch time, total watch time and skip rate: help distinguish distribution from attention/retention. Preserve native units; do not present watch time as a count or infer a completion rate without the required denominator.
- Story navigation and link clicks: help identify exits and responses to an offer. Availability and action breakdown differ by Story type.
- Native follower gains/losses: useful only when Meta supplies the actual events/breakdowns for the account and period. Existing observed follower totals are not a historical follows/unfollows feed.

These are a shortlist, not features enabled by this PR. They need per-platform/type/version verification, sample payloads and live permission checks before rollout. Avoid adding deprecated Page impression/engaged-user metrics merely to make the metric grid larger.

Reference reviewed: [Meta Python Business SDK — InstagramInsightsResult metric declarations](https://github.com/facebook/facebook-python-business-sdk/blob/main/facebook_business/adobjects/instagraminsightsresult.py), used by its IGUser and IGMedia insights methods. SDK declarations alone do not prove that every metric works on every node. The hosted Meta documentation could not be reached from this environment, so the exact current per-node/version support was not independently verified there.

## At-a-glance presentation and optional action metrics

The overview defaults to 30 completed reporting days compared with the previous
30. Four available primary metrics lead the page; additional returned metrics
use a compact row. Confirmed zeroes remain visible, missing totals are omitted,
and organic/paid views never fall back to combined totals. A brief describes
observed visibility/engagement/action changes without claiming a cause or
promising results. Metric buttons select an available native daily series.

The content list ranks **loaded posts only**, not an assumed complete feed.
Post counters are lifetime observations for content published in the selected
dates; they are not summed into account-period totals. Ranking options depend
on returned metrics. Missing counters are omitted rather than filled with zero.

Optional native probes now include Facebook `post_clicks_by_type` for specifically
named link clicks, Instagram media `follows` and `profile_visits`, and Instagram
account `profile_links_taps`. Unsupported/restricted responses remain unavailable;
a failed optional metric does not hide other available post metrics. Existing
expiry and rate-limit errors still stop the request. Link clicks are never
inferred from all post clicks, and per-post follows are never inferred from page
follower totals. Instagram caption URLs are not presented as clickable links.

Follower growth uses only recorded observations within the selected window.
Its actual observation dates
are shown. No change is displayed until two distinct observations are available;
current followers stay separate from period results. Observed changes are not
native full-period follower totals and are not attributed to individual posts.

Paid/organic splits remain limited to native values supplied by Meta. No paid
spend, boost flag or organic reach is inferred by subtracting Ads Manager results
or treating combined counters as organic. Matching boosted-post spend to social
content remains a separate Ads integration concern; this change does not claim
that account/media Insights APIs include all Ads Manager delivery. New probes
use existing permissions; live metric availability still depends on the account,
media type, app access and Graph API version. Cached social payload versions are
advanced so a refresh can request the expanded metrics.
