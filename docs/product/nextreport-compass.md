# NextReport Compass — first beta

Compass is the evidence-backed performance assistant at `/compass`, linked from
the workspace navigation. It is an on-demand briefing and question workspace, not
an unrestricted business chatbot or an autonomous campaign manager.

## Working scope

- Choose an owned client and 7 or 30 completed days. Opening the session produces
  a briefing from stored Meta performance, GA4 and Search Console snapshots.
- Ask for an overview, stronger activity, concerns, next steps, explanations,
  data readiness or previously recorded decisions. Every numerical finding uses
  deterministic calculations and includes its source dates, timezone, observation
  timestamp and dashboard link.
- The current and previous windows remain source-specific. Different source
  cutoffs/timezones are disclosed. Outcomes are never summed across sources.
- Meta campaign findings use comparable outcomes and exclude target mismatches.
  At most twelve higher-spend campaigns enter the context; displayed findings are
  balanced across sources, at most two per source and six per answer.
- Source connection/account, property/site, selected range and current grant
  bindings are checked before reading a snapshot. Stale, future-dated, mismatched,
  disconnected or partial evidence cannot support current recommendations.
- Missing counts are not zero. A zero baseline has no percentage change. A
  practical 20-observation floor and 10% movement screen control activity labels;
  zero recorded outcomes after a baseline of at least twenty are worth reviewing,
  with the low-volume limitation retained. These are not statistical confidence
  tests, causal findings, profitability measures or budget-change instructions.
- Decision memory reads up to ten existing investigation records for the same
  owner, client, current Meta account, currency and timezone. It shows recorded
  changes/targets and valid saved assessments; it does not invent a review.
- Copy the current briefing with its source metadata and limitations. Switching
  client or period remounts an isolated session and cancels outstanding requests.

## Language assistance and limits

Recognised questions are routed locally. An unfamiliar submitted question may use
the configured AI providers only to choose a supported topic from a strict enum.
No dashboard metrics, credentials, raw campaign records or saved decisions are
included in that prompt. Generated prose/numbers/actions/URLs from the provider
are never accepted. Extra response properties or invalid output fall back to help.
Opening/reloading a briefing makes no AI call. The shared dashboard warmup skips
Compass so it does not start a provider sync merely by opening this page.

POST `/api/compass` verifies authentication, active verified subscription, same
configured origin when supplied, a streamed 6 KB request ceiling, strict input,
client ownership and a durable twenty-request/minute owner limit. Unrecognised
language requests also have a thirty/day limit. Responses are private/no-store.
The interactive Compass endpoint invokes no campaign changes, report generation
credits or customer deliveries.

## Deliberate beta boundaries

Conversation history lives only in the mounted page session. Durable business
memory currently comes from the existing decision journal. Social, CRM outcomes,
manual CSV/report-file interrogation, revenue/profit forecasting, arbitrary date
ranges are not included. Daily email delivery is now an optional owner-only feature;
chat persistence and further data sources remain future work.

## Daily delivery

Each client can opt in to one daily briefing to the owner's current verified account
email. Choose 7/30 completed days, an IANA timezone and a local delivery time
(default noon in the client's timezone). No external recipient field exists.
The schedule is off for existing accounts and saving never sends an immediate test.
Pause is available even when access has expired. Saving rotates the intent token.
The additive `20261222120000_compass_daily_delivery` migration must be applied before
activation, using `scripts/deploy/hostinger-apply-compass-daily.py` after a verified
backup. No existing client/report data is rewritten.

The existing five-minute private report-scheduler tick checks Compass after its
existing work when less than 90 seconds have elapsed. It handles at most one due
client per tick, with an atomic ten-minute lease; backlog counts are exposed in the
tick result. Under load delivery can be later than the selected minute. No changes
to system timers, runner credentials or provider scopes are required. Scheduler
activation remains controlled by `REPORT_SCHEDULER_ENABLED`.

Eligible non-current GA4/Search Console data is refreshed using the existing leased
services. Meta is refreshed only when its enabled monitor already uses the selected
7/30-day range; custom ranges are never changed. Failed, disconnected, partial or
stale sources remain labelled and cannot support numerical conclusions. These
background refreshes use provider APIs, without creating reports or calling AI.
Existing separately opted-in Meta monitor alerts retain their current behaviour.

Email intent uses the existing durable outbox and provider idempotency key, stable
per client/local date. Repeated ticks cannot prepare multiple copies for that date.
After downtime, only today's briefing is prepared, followed by the next future local
occurrence; missed days are not replayed. DST folds use the first occurrence and gaps
use the first valid later minute. Schedule changes revoke older queued intent;
a cancelled copy is not replaced on the same local date. Provider-ambiguous sends
are never automatically replaced with a new key.

Every attempt rechecks ownership, opt-in token, verified account, active access,
current recipient, local date, six-hour intent age and the source-evidence fingerprint.
Changed source bindings/data cancel an unsent copy; uncertain prior sends require
provider-log review. Pausing cannot retract an email already accepted by the provider.
The email shows evidence, source dates/freshness, next checks and limits, with a
private Compass link and pause link. No public report token or attachment is created.
Provider acceptance is shown separately from confirmed inbox delivery. Existing
outbox retention clears accepted message bodies and cancelled Compass bodies after
30 days while keeping dedupe
records. Chat history is still session-only.

This release changes no provider scopes, credentials, Meta app-review settings,
report calculations, delivery defaults or public homepage hero content.

## Validation

Fixtures cover arithmetic, zero/missing values, stale/partial data, date alignment,
owner isolation, source/grant binding, missing connections, decision compatibility,
strict AI topic output, provider failure, origin/payload/plan/rate guards and private
responses. Browser checks cover briefing/questions/evidence, client/period isolation,
empty/error states, mobile/light/dark layout and clipboard output. No live Meta,
Google or paid AI calls or customer emails are used during development checks.
