# Light-first workspace

Public marketing, authentication and help pages default to dark. Workspace routes
(`/clients`, `/performance`, `/reports`, `/account`, `/billing`, `/support`, `/admin`
and their children) default to light. Report presentation themes remain independent.

The light workspace uses a subtle sky-blue canvas, white cards, navy text and azure
primary actions. Green means connected/success, amber means a warning, and red means
an error. Logos, screenshots and exported report designs retain their original colors.
Dark workspace mode is still available.

## Preferences

`nre.site-theme` stores the public preference; `nre.workspace-theme.v2` stores the
workspace preference. The versioned workspace key starts existing users in light
mode without inheriting the old site preference or the automatically copied
`nre.workspace-theme` value from #905. Future explicit Light/Dark/System choices
persist independently in each area. The inline boot
script applies the route's theme before paint; the provider handles client navigation
and live system appearance changes. Blocked storage falls back to the route defaults.

## Review coverage

The route render test covers My Clients, new client, client settings, history, Reports,
report editor, account, billing, support, reminders, scheduling, both report import
screens, all three performance entry pages, and administrative support/metrics.
It also covers the public homepage, pricing, about, how it works, contact, demo booking,
case studies, authentication, legal, feedback, referral and help pages. `/download`
redirects to the download guide as intended.

For repeatable fixture HTML export:

```sh
NRE_VISUAL_AUDIT_DIR=/tmp/workspace-route-audit npx vitest run src/components/__tests__/workspace-visual-audit.test.tsx
```

Browser review uses the actual compiled application CSS at 1440px and 390px. It
checks readable text and controls, header/footer, expanded disclosure content and
horizontal overflow. Interactive fixtures exercise populated Meta/Analytics/Search
Console dashboards, date filters/charts, client menus/search, reminder calendars and
save/failure states, and the report wizard. Database/authentication/provider boundaries
are mocked: these are UI checks, not a claim that live integrations were exercised.
No reports, provider connections, emails or production data are changed by the audit.

The audit also fixed wrapping report actions on mobile and made the mobile header
navigation use its own full-width scrolling row. Text contrast checks exclude invisible
content, disabled controls and decorative separators.

## Verification

Theme tests cover route boundaries, defaults, rollout reset, independent preferences,
storage failures and the before-paint script. Browser preference checks cover route
changes, persisted choices, reloads and System mode media changes updating both the
document and React context. Route rendering, API integration and report choice suites
provide regression coverage alongside TypeScript and targeted ESLint checks.

Recorded verification for this change: 76 route/viewport renders passed the text
contrast and document overflow audit; the API suite passed 348 tests and report
choices passed 311. Next SWC compiled all 180 client-marked modules, and TypeScript
passed. Targeted lint has no errors (two existing logo image warnings).

The broader component suite has eight existing failures in
`account-launch-settings.test.tsx` and `meta-account-totals-default.test.tsx`.
The same eight failures reproduce on the unchanged base commit `9b02014e` in an
isolated checkout; the remaining 73 component tests pass. Those failures are not
introduced by this theme change.

The rollout correction is verified with both old keys saved as dark: the boot
script and mounted provider open the workspace light while leaving the public site
dark. Fresh explicit workspace choices survive route changes and reloads; System
mode continues to follow appearance changes. Theme/route tests: 33 passed.

## Visual refinement after rollout

The follow-up review uses the supplied production screenshots and locally rendered
real pages; authenticated production links redirect to sign-in in the test environment.
The workspace canvas is now `#f1f5f9`, with white cards, darker `#334155` supporting
text, darker placeholders and clearer form/control borders. Text links use brand blue
rather than the old black override. Positive status labels are darker to remain readable
on tinted backgrounds. Primary blue and green action labels stay white, including hover.

Account settings have consistent section cards without redundant nested frames. Billing
separates the current plan and paid-through date. Reports have clearer client/title/date
hierarchy. Support labels use the main text color. Performance cards use neutral borders
and tinted semantic status badges; the green View performance action is preserved.
Reminder counts use singular/plural wording and omit a redundant zero-attention count.
The floating WhatsApp overlay is limited to public pages so it cannot cover workspace
forms; existing in-page help and Support links remain available.

Reviewed desktop and mobile route renders, all three populated performance dashboards,
performance badges/actions, reminder calendars/options, all four wizard steps and the
report-ready screen. Interactions use mocked boundaries and do not change live data.
The route renderer also verifies that public chat remains available while workspace
pages have no floating overlay.

## Unified performance styling

Meta, GA4 and Search Console now share the same portfolio card class and the same
light-theme card rule as My Clients: blue left edge, neutral border, white surface,
matching corners and restrained shadow. Linked and setup cards both use this rule.
Ready-account actions use the primary workspace color (blue with white labels in
light mode; the workspace accent in dark mode), replacing the former green fill.
Green remains a connection/improvement status color.

Card descriptions stretch so actions align within each grid row, and long client
names wrap. Platform tabs use a consistent flat selected treatment. Analytics and
Search Console chart focus values use blue in light mode. Detailed tables have
readable sticky headers, alternating rows, hover feedback and tabular numerals.
Existing periods, metric selection and data-gap behavior are preserved.

Validation uses local component renders with mocked provider boundaries: all three
opened dashboards in light/dark desktop/mobile modes; GA4/GSC linked/setup lists,
correct client links, search and long names; Meta cards and badge states; primary
and hover colors, matching blue borders, chart focus/keyboard/metric/date controls,
text contrast and page overflow. Twenty-one focused performance tests, TypeScript
and targeted ESLint pass. No provider or production data is modified.

## Client status and platform tab emphasis

Connection labels use 12px semibold text with darker status dots/text and stronger
light-mode green, neutral and reconnect tints. Client activity dates and reminder
copy use 13px text; generated/scheduled values have stronger emphasis.

The active performance platform is solid primary blue with white text/icons;
inactive platforms have pale blue surfaces and dark blue labels. Hover states keep
this distinction, so navigation remains recognizable without turning every tab into
an equally prominent primary action. The shared rule covers all three platforms.

Validated connected/not-linked/reconnect badges, no-report and upcoming-reminder
copy, long names, menus, search/sort/pagination, all active tab variants and hover
colors at desktop/mobile sizes. Existing dark-mode client flows remain functional.
Thirteen focused tests, TypeScript and targeted lint pass; browser contrast and
overflow checks pass using safe fixtures.


## Approved azure/navy palette

The implemented light workspace follows the approved sky-blue-background preview:
white cards, deep navy `#142d4e` headings, readable `#31465f` supporting copy, and
azure `#1769d2` primary actions with `#1255af` hover. Fine `#c4d7eb` borders and pale
blue secondary surfaces complete the palette. The canvas has a quiet, finite sky-blue
wash near the top/right fading into `#f8fbff`; it is not a fixed or animated effect.
The existing amber logo and semantic green/amber/red statuses retain their identity.

The change is scoped to the light workspace, including clients, all performance tabs,
reports, account/billing/support, reminders/scheduling, and the report wizard. Public
pages and dark-mode palettes keep their existing styles. Saved preferences, report
presentation themes and all backend behavior are unchanged.

Verified using real component fixtures and compiled application CSS on desktop/mobile,
including populated dashboards and interactive wizard/calendar/menu flows. Primary
white-on-azure labels have 5.27:1 contrast; supporting text on the deepest canvas tint
has 8.52:1 contrast. All 76 route/viewport renders pass text contrast and horizontal overflow checks;
45 focused tests and TypeScript pass. Browser requests use mocked provider/data boundaries.


## Wizard refinement

The wizard keeps the approved sky-blue canvas and azure/navy palette. Client identity
and account metadata now have separate lines, and numbered steps distinguish current,
completed and upcoming tasks. Import and Metrics lose redundant outer frames; metric
cards and selected chips use clearer pale-blue surfaces. Support panels share a quiet
visual treatment. Report-ready has a main heading and a roomier two-column next-action
grid. Busy generation stays azure with readable progress; Drive saving has its own
contrasting progress colors. Progress still follows backend and stream stages.

Validated the actual four-step wizard using mocked API boundaries at desktop and mobile
sizes in light and dark modes, including generation and streamed Drive stages at
20/40/60/80/100 percent. No rotating or time-based progress was introduced. The 311
report-choice tests and 143 focused wizard/visual tests pass. TypeScript and CSS compile
checks pass; targeted lint has no errors (one existing hook-dependency warning).
Fixtures do not validate live provider authorization or production deployment.


### Compact wizard header follow-up

Restored the compact step pills, completion dots and desktop arrows. Platform identity
is combined with the client header (for example, “Reporting for Meta Ads”), with the
Meta API import description underneath the client details. The separate platform
summary box is removed; the feature-gated platform-switch control remains available.


### Wizard selected states and weekly defaults

Selected report types and the current compact step use solid azure with white labels.
Other step labels use blue outlines/text. Client names use deep navy #08265e, and
secondary wizard copy uses darker #25364a. These refinements apply to the light wizard.

Fresh weekly reports ignore stale date preferences from a previously completed report
and start at Last 7 days. Explicit edits, active sync date freezing, content report
periods, other report types and draft recovery retain their existing date handling.
Verified with saved custom preferences in desktop/mobile light/dark browser flows,
including subsequent custom-range selection. All 142 focused wizard tests and
TypeScript pass; CSS compiles. Hook lint findings match the unchanged baseline
(six errors and nine warnings); no new lint findings. API boundaries were mocked.


### Readability, fresh defaults and open campaign metrics

Fresh client wizards now always start with Weekly and Last 7 days instead of restoring
the previous report type/content selection. Explicit draft recovery and automation
configuration remain separate. Import-source and cover-budget preferences still persist.
All campaign metric panels render open without collapse controls; validation remains
visible and blocks invalid selections.

Light-wizard body/support copy uses medium weight and deeper #1c2c40 text while bold
headings keep their emphasis. Change client uses a blue outline as a secondary action.
Report help has a lavender tint/edge; feedback text shares a baseline, and the inline
feedback link no longer inherits the support buttons' minimum height.

Verified all four steps with saved Monthly/custom preferences at desktop/mobile sizes
in light/dark modes using mocked APIs, plus custom date reselection and report-ready
layout. All 142 focused tests and TypeScript pass; changed presentation modules lint
cleanly and CSS compiles. No live integrations or production migrations were invoked.


### Client settings refinement

The client settings page uses stronger supporting copy, matching blue-edged source
cards, solid blue Connected badges and pale-blue linked property/site callouts.
Connection controls share readable outlined treatment; save actions retain primary
blue styling. The shared Search Console icon uses a toolbox/chart motif rather than
a generic magnifier.

Recent reports now show the report title and actions without generated/period/expiry
metadata or retention messaging. Titles wrap and actions occupy a separate row,
preventing truncation. Retention behavior itself remains unchanged.

Validated populated GA4, Search Console, Meta and Drive states, disconnected sources
and report rows at desktop/mobile sizes using real component fixtures and mocked
network boundaries. No horizontal overflow. Seven focused tests and TypeScript pass;
changed files lint cleanly and CSS compiles. No live provider changes were performed.


### New client form

New client setup has a white, blue-edged Client details card, a separate optional
branding/budget/notes disclosure, and a pale-blue connection help panel. Labels use
stronger weight, copy uses darker tones, fields have consistent height/borders and
visible focus outlines, and the primary Create client action spans the form width.
A Back to Clients link provides clear navigation. Page-specific styling leaves
existing client-edit presentation independent. Save and validation behavior remain
unchanged.

Desktop/mobile browser fixtures exercised name/currency, optional budget and notes
fields and reviewed collapsed/expanded screenshots without horizontal overflow.
TypeScript and CSS compilation pass; targeted lint has no errors and the existing
logo-image warning. No live clients were created.


### Account and billing refinement

Account/Billing copy uses deeper text and medium weight, section edges match the
workspace palette, and saved connection/live/configured/active states use clearer
green treatments. Manage billing is primary blue. File uploads have aligned padded
controls and consistent button spacing.

Removed outdated branding intro lines. Signup explicitly creates hidden branding
and the Prisma default is hidden; existing saved branding choices are preserved.
Account GA4/GSC connections are reusable default profiles, while Client settings
chooses a client login plus property/site. The explanatory copy now states this.

Slack and Zapier/Make have separate panels with saved/unsaved configuration status,
masked URLs with a Show/Hide control, and network-failure recovery for Save. No
notification is sent by these changes, and Configured does not claim tested delivery.

Twenty-seven branding/account tests, TypeScript, targeted lint and CSS compilation
pass. Desktop/mobile component fixtures verify hidden branding selection, file control
layout, masked URLs, failed save/retry, configured states and overflow. Billing
presentation was captured with sample plan data. Provider/delivery calls were mocked;
no production accounts, billing settings or database migrations were changed.


### Compact Account settings

Client-connection guidance is one sentence and a client-list action. Shared Meta has
brief default-login copy with no user-ID disclosure. Billing and GA4/GSC controls are
removed from Account without deleting saved grants or client links; legacy OAuth
feedback directs to Client settings. Automations is a collapsed disclosure after
Other platform connections. Google Ads connect uses centered flex alignment.

Verified actual Account page markup for scope and section ordering, plus desktop/mobile
component fixtures for compact Meta, centered Google Ads and automation expansion.
Fifty-seven layout/subscription/provider tests and TypeScript pass. Changed-file lint
matches the existing Google Ads baseline (one error/one warning); no new findings.
