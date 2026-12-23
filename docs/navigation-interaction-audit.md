# Navigation and interaction audit

The existing structure remains: Clients, Compass, Performance and Reports are primary workspaces; Reports contains Desk, Library and Automation. Account, Billing and Support are account tools. Public pages retain their marketing navigation.

## Verified fixes

- Automation URLs containing encoded client names could redirect to themselves. Both decoded and encoded route segments now resolve after ownership checks; renamed clients still canonicalize.
- Reports stays selected while viewing a client’s automation workspace.
- The workspace header fits a 360px viewport; very narrow or longer translated navigation can wrap instead of overflowing. Phone reporting tabs use compact labels without clipping the automation tab.
- Marketing mobile navigation closes with Escape or an outside click, restores keyboard focus on Escape, and exposes its expanded panel relationship.
- Login/signup help reaches public Contact rather than a protected Support route that sends signed-out visitors back to login.
- Account settings no longer links to a missing “Other platforms” section.
- Social Stats only offers the Content Coach shortcut when its selected Page and content section exist. Removing the last accessible Page clears the applied scope.
- The workspace footer links directly to report work, Account, Billing, Support and guides. Footer navigation landmarks are named.
- Enabled native buttons, disclosure controls and selectors use a pointer cursor; disabled native controls show a disabled cursor. Keyboard focus defaults also cover public forms and footer links.
- Back is disabled alongside busy wizard actions, including mobile generation, and becomes available again when work finishes.
- Client-card performance links open Meta Ads, GA4 or Search Console according to the client’s saved setup. Website-report shortcuts retain GA4 context.
- “Set maintenance task” opens the task form with that client selected, replacing the old routine label and empty filtered-list handoff.
- Active paid accounts see Manage plan on Pricing, pointing to Billing instead of starting a checkout the payment API would reject. Trial and anonymous checkout paths remain available.
- A failed or stalled checkout SDK download is bounded and retryable; concurrent clicks share one download. Initialization failures restore the button and ask the user to contact support before starting another checkout. No payment creation or verification logic changed.

## Validation

Production build and TypeScript passed. The full regression suite passed 5,617 tests, with 92 integration/environment-dependent tests skipped. All 258 component tests and additional billing, route, navigation, checkout-loader and reporting checks passed. A pre-existing set-state-in-effect lint diagnostic remains in the legacy Website CSV wizard’s unchanged preview effect; its destination prop is the only change there. Browser checks used local fake accounts and controlled provider responses, including import/campaign/objective/metric workflows, report history and copying, Desk confirmation, sharing, dashboard retry, Compass and Coach recovery.

The page walkthrough covered public pages, login/signup/password recovery, Clients and setup, Account/connections, Billing, Support, Compass, Reports and all four performance dashboards. Light/dark desktop and phone layouts were checked; menu checks additionally covered 320, 768 and 1024px widths. A separate crawl checked 58 linked internal destinations.

No database migration is needed. No real client emails, provider syncs, paid AI calls or payment operations were invoked. Direct production browsing is unavailable in this environment; live Meta/Google consent, actual payments, inbox delivery and production latency remain live acceptance checks. Test results establish local behavior, not those external outcomes.

The subsequent [mobile, theme and regional audit](mobile-theme-region-audit.md) adds native-template rendering, regional checkout enforcement and property-local GA4 reporting. It also resolves the Website preview effect diagnostic described above and protects preview requests against stale responses and timeouts.

The [lint follow-up](lint-maintenance-audit.md) clears the remaining maintained-code diagnostics and adds a zero-warning CI gate. Physical device and live-provider acceptance is tracked in the [closure checklist](audit-live-acceptance.md).
