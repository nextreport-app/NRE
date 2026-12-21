# Content Coach: saved experiments and review memory

This extends the content evidence beta into a durable, manually reviewed loop.

## Workflow

1. From an eligible finding, save a business description, goal, one proposed change,
   draft (if any), and declared promotion context. The server recomputes the finding
   from owned current observations and freezes the reference and peer evidence.
2. Publish the test yourself. Update/load content, then choose a new post of the same
   format published after the plan was saved. Publication does not happen in NextReport.
3. Return at the review time: the linked post's publication time plus the reference's
   observation age. Update Social Stats near that time; there is a 24-hour capture window.
4. Save learning notes and review. Metrics come from recorded observations, never from
   numbers entered by the user. The first suitable current/retained previous observation
   is used. Later lifetime totals are not substituted for a missed observation window.
5. Reviewed plans remain in the journal across date filters and devices. Reuse saved
   business context or copy the saved draft. Up to three recent goal-matched reviews
   (from the latest twenty) inform future optional AI drafts for this same bound source.

## Interpretation

Reviews describe higher/lower/similar recorded values against the frozen peer median,
using a descriptive +/-10% band, not statistical significance. Reach must be measured
and at least 100. Rate goals require at least 10 interactions / 5 link clicks on the
follow-up and 30 interactions / 15 link clicks across baseline peers. Weak/unknown
baselines, missing counters, missed windows and unknown/changed promotion context
are inconclusive. Promotion context and learning notes are user reports, not verified
ad-spend evidence. Clicks are not leads/purchases. No causal or profit claim is made.

## Storage and boundaries

No new migration is required. The existing PerformanceExperiment table supports
social-property records. Content Coach uses provider `social` and the separate
source namespace `coach:<platform>:<external Page/Instagram ID>` with its own versioned
JSON schema. The CRM experiment API's source whitelist excludes this namespace;
no CRM outcome fields are repurposed for social metrics. Source rebindings isolate
old history. Property/account deletion cascades the journal through existing FKs.

Every API request checks session ownership and current binding. Writes additionally
use the existing verified/subscribed social access boundary. Origin, input bounds,
write limits, scoped pagination, idempotent UUID creates and atomic version/status
updates protect the lifecycle. Final reviews/stops cannot be rewritten. The source
binding is included in the conditional update. Data is private/no-store.

Read history does not require a still-valid Meta token; it remains owned history.
Creating/linking/reviewing requires current social access and suitable observations.
No provider token, customer-level outcome data or secret is stored in a plan.

## Deliberate remaining scope

There is no automatic publishing, background follow-up capture or reminder yet.
The UI explicitly asks users to update during the review window. Unsaved form edits
are not autosaved. Plans are immutable after saving; stop and create another if the
proposed change needs revising. Controlled experimentation, paid spend reconciliation,
website activation/purchase attribution and automatic business optimization remain
separate future work.

## Verification

- Pure lifecycle/measurement tests: maturity, same-age/historical selection, missing
  counts, weak samples, promotion context, goal semantics and frozen baselines.
- Route tests: owner/source isolation, cross-origin writes, forged evidence, idempotent
  create, version conflicts, state transitions, finality, quotas and reload reads.
- Embedded PostgreSQL executes the existing table migration, verifies the coach
  source namespace, durable close/reopen, conditional version updates and cascade.
  This checks SQL constraints; it is not a production-database test.
- Browser fixtures use real components and synthetic/mocked server data. Test save,
  refresh restore, draft/context recovery, publication, wait gate, final review,
  frozen-baseline behavior and account isolation on mobile/desktop and both themes.

## Final workflow review

The journal stays available when viewing organic/paid activity or Stories;
evidence screening still requires All activity and non-story content. Loaded
published experiments inside their 24-hour capture window are highlighted and
shown first. Review controls stay disabled before the baseline age is reached.
The opening/closing times use the device's local timezone; crossing the window
still permits a review from a valid retained observation, without treating later
lifetime counters as evidence of improvement.

Ordinary content updates preserve the typed business description and content
goal. Changing the observed reference invalidates its unsaved AI draft. Explicitly
saved plans retain their frozen draft and baseline. These in-page fields are not
browser-refresh autosave. Page/platform changes and refreshed connection
revisions reset the view rather than reusing another source's journal/context.
The Social Stats header links directly to Content Coach.

Coach writes compare the Page/Instagram binding used for access/evidence with
that used for journal scope. A re-link between those reads returns a conflict
instead of placing an old-account baseline in the new account's journal.
Automatic publishing, background follow-up collection/reminders and controlled
causal/ROI measurement remain outside this beta.

## Automatic follow-up

See [capture and reminders](content-coach-automation.md). Linked tests now support
durable automatic age-window capture, notification-bell reminders and opt-in
owner email reminders. Final review stays explicit; older descriptions of a
manual-only capture workflow above describe the initial release.
