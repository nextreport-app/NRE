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
No campaign changes, report generation credits, customer deliveries or database
migrations are invoked by Compass.

## Deliberate beta boundaries

Conversation history lives only in the mounted page session. Durable business
memory currently comes from the existing decision journal. Social, CRM outcomes,
manual CSV/report-file interrogation, revenue/profit forecasting, arbitrary date
ranges and scheduled noon/email delivery are not included. The sidebar states
these limits. Scheduling, additional sources and persistent conversations need
separate preference/retention design and explicit delivery opt-in; the same
normalised evidence and deterministic answer engine can support those later.

This release changes no provider scopes, credentials, Meta app-review settings,
report calculations, delivery defaults or public homepage hero content.

## Validation

Fixtures cover arithmetic, zero/missing values, stale/partial data, date alignment,
owner isolation, source/grant binding, missing connections, decision compatibility,
strict AI topic output, provider failure, origin/payload/plan/rate guards and private
responses. Browser checks cover briefing/questions/evidence, client/period isolation,
empty/error states, mobile/light/dark layout and clipboard output. No live Meta,
Google or paid AI calls or customer emails are used during development checks.
