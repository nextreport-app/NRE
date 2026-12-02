# Meta objective-aware comparisons

The dashboard uses the report wizard's canonical objective packs for primary results/costs and the supporting metric pair. Purchase campaigns show eight metrics (spend, reach, impressions, purchases, cost/purchase, CTR, add-to-cart and ROAS); ROAS is the fourth highlight. Incidental Meta/website leads, checkout, all-click and other fetched extras cannot enter a purchase comparison. Equivalent goal-specific rules cover leads, traffic and other supported packs. Missing selected-pack values remain unavailable rather than substituting unrelated outcomes.

Account results remain grouped by objective/cost definition. Acquisition costs divide that group's spend by that group's results; ROAS uses summed conversion value divided by matched campaign spend, never averaged campaign ROAS. Unique reach stays account-reported and is never summed. A campaign with no spend and no impressions in a period no longer invalidates the group's observed results. Missing result evidence in a campaign with delivery still keeps that group unavailable. This fixes account purchases showing unavailable because a paused campaign has no current-period result row. Previous-period activity remains part of the matching account totals.

Campaign cards and summary signals exclude campaigns with zero selected-period spend. Previous-period account totals are retained. Comparison summary, Account totals, Campaign comparisons and campaign cards show the actual saved comparison windows, duration, timezone and which period the highlights represent. Custom periods use selected-period wording. Removed redundant totals chips, requested helper phrases and campaign-name arrows.

Strong performance replaces Improvement display labels. Spend increases are green and decreases red, with a tooltip identifying a spend change rather than an efficiency verdict; result/cost semantics and stale-data safeguards remain unchanged. Back navigation is a text link, Refresh a secondary outlined action and Analyze performance the primary CTA. Loaded-data status is compact.

Validation:
- API suite: 488 tests passed.
- Performance-monitor, dashboard and navigation suite: 203 tests passed, including zero-delivery aggregation, missing active evidence, weighted purchase costs/ROAS, mixed objectives, canonical supporting pairs, spend colors, zero-spend exclusion and snapshot dates.
- TypeScript, targeted ESLint and diff checks passed.
- Eight mocked browser cases: purchase-only/mixed accounts, 390/1440px and light/dark; verified account purchases, eight-metric purchase cards, ROAS highlights, relevant metrics, dates, spend color, zero-spend exclusion, no overflow/runtime exceptions. Screenshots reviewed.
- Production webpack build passed.

No live Meta API reads, report generation, campaign changes, client-record writes or emails were performed during validation. This change corrects presentation/aggregation of existing fetched facts; genuine provider data gaps remain unavailable.
