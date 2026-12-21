# What’s working: small-business content coach (first beta)

## Product promise

Help a small business inspect a stronger recorded post, understand the comparison,
and prepare one practical content experiment. This is the first vertical slice of
an evidence → action → review workflow, not a finished daily growth coach.

Location: Social Stats → All activity → above Content explorer. Existing Page /
Instagram professional-account permissions and subscription access still apply.
Meta app approval and actual metric availability remain external launch gates.

## Shipped scope

- Three goals: discovery (reported reach/viewers), interactions per 100 reached,
  and link clicks per 100 reached. Website interest is a proxy, never a sale or enquiry.
- Uses up to the first 100 loaded posts matching the selected format, with explicit pagination/partial-data context.
- Deduplicates posts and preserves missing values. Stories, unknown formats, invalid
  dates/counts, posts younger than 72 hours or older than 30 days, observations older
  than a day, and posts with fewer than 100 reached are not used.
- Candidate and at least three peers share platform and format. Ages differ by at
  most 24 hours, relaxed to 48 hours once both posts are at least a week old.
- Compares against the peer median. Practical screening requires 20% relative
  difference plus 100 reached or 1 interaction-rate point / 0.5 link-click-rate points.
  The stronger post also needs 10 interactions or 5 link clicks for rate goals.
  These are transparent heuristic floors, not statistical confidence thresholds.
- Exposes reference and peer posts, calculated values, sample size, a next experiment
  and review measure. Flat/insufficient samples explicitly recommend waiting.
- Lifetime counters can mix paid and organic distribution. Promotion/audience are
  not controlled. This does not identify a causal creative effect or a geographic winner.
- Optional AI creative drafting takes the user’s business context and reference
  caption. It returns a reviewable opening, caption, production steps and CTA.
  It does not decide which post performed better, publish anything or change spend.
- Draft API authenticates ownership/subscription, recomputes the finding from current
  owned observations, checks source version, validates output and limits calls to
  10/hour per user. Uses existing provider keys/deadlines; provider failure does not
  block the evidence brief. There are no automatic AI calls.
- Copyable experiment brief, plus a [persistent journal](content-coach-journal.md).
  Explicitly saved plans retain business context, goals, drafts and frozen evidence.
  Unsaved form edits still require saving; they are not automatically persisted.

## Learning-loop progress

The durable, manually reviewed journal is now implemented. Its design covers: confirmed one-change plan,
linked source posts, frozen age-matched baseline, actual publishing timestamp,
promotion record, follow-up post and goal-appropriate observations. Wait until
both observations have comparable maturation. Record decisions and uncertainty,
not automatic causal lift. Ownership, revision conflicts, deletion and expiry must
be tested. Do not reuse CRM outcome fields for social interactions.

Automated age-window capture and reminders are implemented in [the follow-up](content-coach-automation.md). Future extensions include deeper account goals/constraints, feedback on impractical recommendations,
website activation/purchase instrumentation, and explicit attribution. Ads and
organic data need distinct interpretation. Do not promise virality or profit.

## Pilot

Recruit a small group of businesses that already publish regularly. Review the
briefs with them. Measure executed experiments, returning reviews and willingness
to pay—not daily page visits alone. Use NextReport’s own content as one pilot,
without substituting demo data for a connected customer’s results.

## Validation

Pure screening tests, private route tests (auth/ownership, origin, source changes,
invalid evidence, provider failure and rate limits), existing social regression
suite and TypeScript/lint. Local browser fixtures use synthetic posts and mocked
AI output; cover mobile/desktop, light/dark, retry, copying, goal/account isolation.
No real Meta account or paid model request is used by those fixture tests.
