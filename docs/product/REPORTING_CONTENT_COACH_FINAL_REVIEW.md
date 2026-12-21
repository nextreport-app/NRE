# Reporting Desk and Content Coach final review

## Fixed

- Reporting Desk searches retain the selected client and status. Filter counts
  use the searched client/routine scope. Unknown status filters recover to All.
- Reviewing an approved ready report preserves its originating queue query;
  manual completion history links stay scoped to the client.
- Ready-report SQL now matches DAILY/DAY_BREAKDOWN in both directions, consistently
  with completion matching. Verified using the migrated PostgreSQL schema.
- Content Coach keeps its journal visible in organic/paid activity and Stories
  views. Screening remains restricted to All activity and non-story content.
- An ordinary content refresh retains typed business context and the selected
  content goal. New evidence invalidates the unsaved AI draft. Saved plans keep
  their frozen baseline/draft; these edits are not browser-refresh autosave.
- Published experiments currently inside their capture window are highlighted
  and shown first among loaded entries. The exact opening/closing times are
  visible in local time. Review is disabled before maturity and remains possible
  afterward when suitable earlier evidence was retained.
- A Page/Instagram re-link during a Coach write cannot attach old-source evidence
  to the newly bound source. Metadata revisions reset the view on reconnection,
  while normal refreshes preserve same-source context.
- Social Stats includes an Open Content Coach shortcut.

## Verification

- Production build and focused lint checks passed; no migration was added.
- API route suite: 90 files / 696 tests passed, including source-binding conflicts.
- Reporting workflow suite: 225 passed; opt-in database cases separately executed.
- Social/desk suite: 106 passed, including capture-window boundaries and retained
  evidence after the window closes.
- Six real PostgreSQL suites: 48 passed in a newly created disposable local
  database with all existing migrations applied. Includes daily aliases, manual
  completion/undo, concurrent requests, routines, delivery defaults and archives.
- Real built-app browser checks at 390/1440px: scoped search, actual-date external
  completion, next cycle, scoped history, undo and overdue restoration passed.
- Real Coach components with synthetic observations and mocked API/AI responses
  at 320/390/768/1440px in both themes: context retention, drafting, save, activity
  filters, publication, early-review gate, frozen-baseline review, refresh restore
  and account isolation passed. No page errors or horizontal overflow detected.

Local validation used isolated accounts/data. No live Meta requests, paid AI
requests, production email sends or payment events were invoked by this review.
Existing production grants and schedules are preserved. No PDF work was included.

## Current limits

Content Coach remains a manually reviewed beta. There is no automatic publishing,
background follow-up observation capture or reminder yet. Users must refresh
Social Stats and load the linked post during the 24-hour capture window. Missing
or incompatible evidence remains inconclusive. Paid promotion is user-declared;
observational changes do not prove causal lift, leads, sales or profitability.

Email acceptance in Reporting Desk is distinguished from confirmed inbox delivery.
This review did not add recipient-open tracking or certify actual provider
permissions/metric availability for a newly connected external customer.
Google/TikTok reporting remains deferred; Meta-only launch scope is unchanged.
