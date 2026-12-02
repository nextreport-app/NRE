# Meta comparison dashboard clarity

Base: main `9440a1d0` after PR968.

## Changes

- Budget tracking and review-email controls now live on the client settings page (`/clients/:id#budget-monitor`). The approved budget remains editable in the existing Client settings form, avoiding a second budget input. The dashboard links to these settings instead of embedding their forms or the Status & email alerts guide.
- Performance setup switches from first-load instructions to a loaded/saved comparison message when snapshot facts exist. Dashboard activation retains the saved email preference rather than offering email settings inline.
- What improved replaces the gains dropdown. Qualified, fresh gains are grouped by campaign with previous → current values and green signed-percent badges. Lower costs remain green when they represent a qualified efficiency gain; warnings and stale data are not celebrated as gains.
- Account totals and Campaign comparisons each show the snapshot's selected and previous ranges and account timezone. Labels follow the actual displayed facts, not unsaved comparison controls.
- Future alert emails link preferences/budget review to Client Settings. Old dashboard budget-hash links redirect there. The main performance-review email CTA still opens the dashboard.

## Verification

- 208 tests across 21 targeted suites passed, covering dashboard rendering, meaningful-improvement rules, comparison semantics, alert policies, and budget monitoring. Final alert-link suites also passed after updating their destinations.
- Eight synthetic browser cases covered dashboard activation and client settings at desktop/mobile widths in both themes. Checked first-load → updated transition, removed dashboard forms, grouped green positive/negative changes, date ranges, campaign anchors, budget/email setting requests, failed-email-preference rollback, and no horizontal overflow or browser exceptions.
- Screenshots reviewed at desktop/mobile widths.
- Production compile, TypeScript, changed-file ESLint, and whitespace checks passed.
- Corrected the existing alert-email test's stale wordmark-height assertion (33 → 28) to match the current unchanged brand asset.

Browser provider/backend responses and test delivery queues were mocked. No production clients, budgets, preferences, reports, or email recipients were modified.
