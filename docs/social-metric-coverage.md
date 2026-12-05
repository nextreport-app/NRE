# Social dashboard metric review

The dashboard is a supported subset of Meta insights, not an exhaustive copy of Facebook/Instagram's native tools. A metric must be supported for the node/content type, API version and granted permissions before it is useful to display. Unavailable data stays null, not zero. Some metrics in native apps are not exposed through the API.

## Current coverage

| Area | Facebook | Instagram |
| --- | --- | --- |
| Selected vs previous dates | Page media views, unique range viewers where supplied, post engagements, Page actions, new Page likes | Views, unique range reach, interactions, profile views where supported, likes, comments, shares, saves |
| Current audience | Followers, Page likes, recorded follower observations | Followers, recorded follower observations |
| Content lifetime counters | Views, viewers, reactions, comments, shares, all-type post clicks; interactions only when native inputs support them | Views, reach, likes, comments, interactions, shares, saves |
| Active Stories | Provider-supported counters for active Stories | Provider-supported counters plus optional native replies (added in this change) |

Daily series appear only when Meta returns daily points. Unique reach/viewer range totals are never reconstructed by summing daily unique counts. Selected content dates mean publication dates; the content counters are lifetime observations, not engagement earned only in that date window. Replies are an aggregate metric, not access to private reply messages.

The confusing demographic breakdown has been removed from the dashboard. Its existing API implementation is retained, without a visible panel or automatic demographic requests. Unsupported organic/paid controls and empty daily-series notices are hidden.

## Valuable next candidates

Meta's first-party SDK lists the content metrics in the first three groups below. They are worth validating with real account/content fixtures; native account growth would also be useful if available:

- Reel average watch time, total watch time and skip rate: help distinguish distribution from attention/retention. Preserve native units; do not present watch time as a count or infer a completion rate without the required denominator.
- Story navigation and link clicks: help identify exits and responses to an offer. Availability and action breakdown differ by Story type.
- Content-driven profile visits and follows: help connect individual content to interest in the business. Do not substitute these for account-wide follower growth or verified sales.
- Native follower gains/losses: useful only when Meta supplies the actual events/breakdowns for the account and period. Existing observed follower totals are not a historical follows/unfollows feed.

These are a shortlist, not features enabled by this PR. They need per-platform/type/version verification, sample payloads and live permission checks before rollout. Avoid adding deprecated Page impression/engaged-user metrics merely to make the metric grid larger.

Reference reviewed: [Meta Python Business SDK — InstagramInsightsResult metric declarations](https://github.com/facebook/facebook-python-business-sdk/blob/main/facebook_business/adobjects/instagraminsightsresult.py), used by its IGUser and IGMedia insights methods. SDK declarations alone do not prove that every metric works on every node. The hosted Meta documentation could not be reached from this environment, so the exact current per-node/version support was not independently verified there.
