# Meta budget & pacing

No migration or new credentials are needed. Existing positive `Client.monthlyBudget` values remain approved targets and retain their prior monitoring rules. Clients with no approved target use Meta-based planning when monitoring is enabled. Saving an approved target switches back to approved mode; the explicit Remove approved target action clears it and restarts automatic observations. It also clears the monthly budget used elsewhere for that client, so this is deliberately labelled as removal.

## Workflow

In Client settings → Budget & pacing, connect a Meta ad account, select Sync budgets & spend to preview the plan without enabling alerts. Enable monitoring/email alerts for background checks and notifications. Automatic mode needs no typed amount. A server cron already configured in vercel.json scans enabled accounts daily even when the page is closed. The endpoint also supports an authenticated external scheduler for more frequent checks, subject to existing rate limits; do not imply hourly monitoring on the current daily Vercel schedule. Existing five-minute leases/cooldowns and ownership/provider guards remain in force.

Campaign and ad-set budget settings are read with ads_read, never modified. Campaign budgets take precedence over child ad-set budgets. Otherwise only active ad-set budgets under active campaigns contribute. Currency, timezone and account ownership must match. Cursor pagination remains account-scoped and rejects malformed or incomplete responses. Amounts are decoded using the currency's minor-unit exponent; currencies other than zero/two fractional digits require an approved target.

## Planning and limitations

The Meta-based plan is an estimate, not a monthly cap or a promise of delivery. Before the first observation in a month, use actual completed-day account spend. From that observation forward, record the configured daily allocations; future dates assume unchanged settings. Preserve past observed allocations on budget changes; restart forecast learning with completed spend at the change. Schedules use account-local dates and count start/end dates as full days. This is not an exact intraday/daypart or future automated-rule simulator.

Lifetime budgets are displayed separately. Unknown budgets or lifetime allocations suppress the automatic monthly target/alerts rather than inventing a split. An approved monthly target remains available for those accounts. A gap in daily observations makes the historical plan uncertain and pauses automatic target alerts for that month; the UI explains this and an approved target can be used instead. Current settings and actual spend can still be inspected.

Automatic forecasts use actual delivery relative to planned completed-day allocations since the last change, applied to remaining scheduled allocations. Require at least three positive-budget completed days, stable settings, and consecutive observations. Do not extrapolate zero spend before a future start into an underspend warning. Approved targets keep existing completed-day forecasts, variance and late-month thresholds. Read-only alerts do not enforce spending limits.

## Emails

Automatic-plan alerts are warnings and respect email opt-out; approved-target critical alerts retain existing policy. Keys distinguish automatic plans from approved targets and deduplicate by month/target/level. Queue delivery rechecks current ownership, target/source, freshness, opt-in, eligibility and alert state; settings changes cancel obsolete queued messages. Never send from failed or uncertain automatic snapshots. This change does not send live emails as part of development validation.
