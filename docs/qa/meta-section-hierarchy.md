# Meta comparison hierarchy and expanded metrics

Comparison summary, Account totals and Campaign comparisons now begin with 24px headings, distinct flat blue icons and a blue top border. Saved comparison dates use a larger duration heading and separate selected/previous date blocks. All sections share this presentation. Removed the gains-count heading and selected-period helper phrase; campaign labels precede names. Metric labels, values and percentage badges are larger. Mobile metric rows show selected, previous and change together, while desktop retains comparison tables.

The previous strict eight-metric pack is expanded: common delivery metrics (spend, impressions, reach, primary results/cost, frequency, link clicks/CPC, CPM and CTR) are eligible for every objective. The wizard's objective pack identifies relevant conversions: purchase funnels show ROAS, purchase value, add-to-cart, checkout and landing-page metrics without unrelated lead events. Website leads/traffic show relevant landing-page metrics; instant forms do not inherit website/purchase conversion pairs. Primary result aliases are deduplicated when both periods match. Account goal totals remain separate and unique reach is never summed.

Account outcome colors now ignore a verified no-delivery period when checking comparability, provided the other period has observed primary results. Ambiguous active campaigns still suppress favorable/unfavorable ratings. Fresh purchases rising and cost per purchase falling therefore receive the correct green badges even when another campaign had no current delivery. Stale and missing evidence remains neutral/unavailable.

Validation:
- API suite: 488 tests passed.
- Performance-monitor and dashboard suite: 197 tests passed, including expanded common/objective metrics, no incidental purchase-campaign leads, no-delivery comparability, ambiguous active evidence, section headings and removed copy.
- TypeScript, targeted ESLint and diff checks passed.
- Eight mocked browser cases: purchase-only/mixed accounts, light/dark, 390/1440px. Verified larger headings/dates, three flat icons, removed labels, positive account results and declining cost colors, expanded metrics, no zero-spend cards, no page overflow or runtime exceptions. Screenshots reviewed.
- Production webpack build passed.

No live account, Meta campaign, email, report or provider connection was changed during validation. Provider fields without evidence remain unavailable.
