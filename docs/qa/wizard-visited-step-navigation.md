# Progress labels only revisit reached screens

Base: main `75e999f0` after PR966.

Upcoming screens remain disabled in progress navigation even when import/objective/metric data is already ready. Only the bottom Continue CTA advances to a new stage. Once reached through that flow, a stage can be reopened from its label. Reopening reached screens continues to preserve report choices and preview; forward required-data checks still apply if choices change.

The guard exists in both the indicator and navigation handler, so a permissive readiness callback cannot unlock an unvisited label. Progress clicks no longer invoke Continue handlers or mark upcoming screens visited.

Validation: nine progress/metric tests passed. Eight synthetic API/CSV browser flows across desktop/mobile and light/dark themes checked that Metrics and Review are disabled on Campaigns, direct navigation attempts cannot advance, the bottom CTA unlocks the next stage, reached screens can be revisited without changing report state, the current tab remains blue/white, and generation succeeds afterward. Production build/TypeScript, changed indicator/test lint, and whitespace checks passed. The existing wizard hook lint baseline is unchanged.

Provider/backend boundaries were mocked. No live client data, reports, or messages were changed.
