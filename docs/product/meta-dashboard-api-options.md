# Meta dashboard: additional read-only data options

Reviewed against NextReport's integration and Meta's official Python Business SDK field definitions on 3 December 2026. This is a capability shortlist, not a promise that every field works for every ad account, format, attribution setting or breakdown. NextReport's configured default Marketing API version is v26.0 (environment-overridable), with ads_read authorization.

## Existing integration

The dashboard reads full-period account/campaign comparisons and selected ad-set/ad comparisons. It reads spend, reach, impressions, clicks, link clicks, actions, action values, optimization goals and supported conversion/video evidence. Current ad status and safe creative thumbnails are fetched for selected ads. The wider report integration already supports daily insight queries. Result and cost metrics are mapped to each entity's objective; reporting scope and attribution must remain consistent.

## Additional options

| Data | Possible dashboard use | Qualifications |
| --- | --- | --- |
| Daily time series | Spot the date results changed; compare spend, results, cost and ROAS trends | Daily reach cannot be summed into period reach; current-period days may be incomplete |
| Platform, placement and device breakdowns | Compare Facebook/Instagram, Feed/Stories/Reels and device performance | Supported breakdown combinations and available result metrics vary |
| Age, gender, country and region breakdowns | Show which aggregate segments are delivering results efficiently | Aggregate insights, not individual audience identities; small/restricted segments may be unavailable |
| Video engagement | ThruPlay, average watch time, 25/50/75/95/100% watched and cost per ThruPlay | Only relevant supported video formats; distinguish plays, people and percentages |
| Creative content | Show headline, body text, image/video references, call to action and destination alongside performance | Dynamic/Advantage+ creatives can have multiple assets; do not invent per-asset attribution |
| Delivery and configuration | Current delivery state, budget, schedule, bid strategy, goal and configured targeting | Current settings do not establish historical settings or cause of performance change |
| Quality diagnostics | Ad-level quality, engagement-rate and conversion-rate ranking where available | Not account-level scores; eligibility and sufficient delivery required |
| Additional action metrics | Outbound clicks, engagement, messaging or other observed conversion actions | Select by objective; do not show incidental metrics or add overlapping action aliases |
| Attribution settings | Explain how results were counted and detect mismatched comparison settings | Changing windows can change reported results; do not silently mix settings |

Raw lead contact records require a separate authorized lead-retrieval workflow. Organic Facebook Page/Instagram account insights also belong to a separate product connection/permission workflow. Ads insights do not identify individual people reached or provide competitors' private performance data.

## Recommended order

1. Daily trends, then platform/placement comparisons: clear answers to when and where performance changed.
2. A creative explorer with text and relevant video metrics: helps users decide what to test next.
3. Demographic/geographic segments and optional delivery diagnostics.

Fatigue alerts, wasted-spend flags, contribution analysis and recommendations should be calculations built by NextReport from sufficient observed history. They are not direct Meta API conclusions or causal explanations.

## Official references

- [Insights fields and breakdowns](https://github.com/facebook/facebook-python-business-sdk/blob/main/facebook_business/adobjects/adsinsights.py)
- [Ad-set budget, schedule, goal and targeting fields](https://github.com/facebook/facebook-python-business-sdk/blob/main/facebook_business/adobjects/adset.py)
- [Creative fields and asset specifications](https://github.com/facebook/facebook-python-business-sdk/blob/main/facebook_business/adobjects/adcreative.py)
- [Marketing API Insights documentation](https://developers.facebook.com/docs/marketing-api/insights/)

The SDK source was inspected directly. No live ad-account eligibility or provider response was tested for these proposed additions. New data sections require their own scoped queries, validation and UI work.
