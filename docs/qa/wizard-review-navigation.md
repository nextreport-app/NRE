# Review navigation preserves report state

Base: main `8624d893` after PR964.

Completed progress destinations now reopen their screens without clearing preview/generated state or rerunning Continue's save handlers. Required-data checks still apply to forward navigation. Actual report edits continue to use the existing invalidation and preview-refresh paths.

The active-step fill was previously restricted to a span selector, while progress destinations are now buttons. A scoped rule gives the current button solid blue with white text in both themes.

Validation: eight component tests passed. API and CSV browser flows each ran on desktop/mobile in light/dark themes. After reaching Review, the browser revisited Import → Campaigns → Metrics → Review, compared imported session/source, report type, campaign selections, edited metric selections (including an added metric), objective mappings, dates, previous-month choices, and budget toggle, and verified the preview remained available. Each selected tab's active semantics, solid-blue background, and white text were asserted. The flow then generated successfully using synthetic data. Production build and TypeScript passed; whitespace checks passed.

Browser provider/backend boundaries were mocked. No production report or client data was changed.
