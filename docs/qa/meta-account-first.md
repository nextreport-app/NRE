# Account-first Meta dashboard

Removed the Comparison summary section and its selected campaign gain/issue cards. The comparison content now begins with Account totals (open by default, including single-campaign accounts), followed by Campaign comparisons. Every selected-period spending campaign remains represented once in the campaign section; objective-specific metric selection, dates, change colors and status badges are unchanged.

The stale-data notice and applicable read-only budget warning now live inside Account totals. Budget settings still link to Client settings. Alert evaluation and email behavior are untouched. Removed the unused summary rendering helpers and gain-badge styling.

Validation:
- Performance-monitor and dashboard suite: 199 tests passed, including account-first ordering, open totals, no repeated summary, one card per spending campaign, eight-campaign coverage, dates and stale-data notice.
- Workspace SSR visual fixture passed.
- TypeScript, targeted lint and diff checks passed.
- Eight mocked browser cases: purchase-only/mixed accounts, mobile/desktop and both themes; verified no summary, totals open, two main icons/headings, all spending campaign cards, retained metrics/colors/dates, no page overflow/runtime exceptions.
- Production webpack build passed.

No live client records, Meta campaigns, emails or reports were changed.
