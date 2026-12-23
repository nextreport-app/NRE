# Repository lint maintenance audit

The initial scan reported 70 errors and 93 warnings. Maintained application code, tests and scripts now pass `npm run lint`, with zero warnings allowed. CI runs that command before the objective/reporting regression gates.

## Configuration scope

- `.cjs` deployment/QA scripts and the legacy CommonJS API-test wrapper may use `require`. Application TypeScript/ES modules keep the import rule. Converting host utilities to a different module system is unnecessary for this cleanup.
- `reference/` is the archived Google Apps Script/source-of-truth material documented in the README. It remains unchanged; its global entry points are not application modules.
- Generated browser-check bundles under `storage/browser-checks/` are excluded like `.next/`, `build/` and `out/`.
- Explicitly unused positional parameters use an underscore prefix. Object-rest destructuring may deliberately discard a field. Unused maintained imports, local variables and functions continue to be checked; any warning fails the lint command.

## Code changes

- Removed unused imports, private helpers, constants and calculations whose results were unused. Reporting/source-accounting regression tests remain the functional authority.
- Corrected the test VM's local `module` binding while preserving the injected CommonJS `module.exports` object.
- Wizard preference and completed-report restoration run after browser hydration and cancel on navigation. Restoring a report uses current callbacks without rerunning on ordinary form edits; failed or timed-out recovery returns to history instead of leaving a spinner.
- Client budget state is scoped to its client/initial settings. A stale focus-refresh response cannot overwrite another client's state.
- CSV alignment state/attempts are scoped to the selected dates, report type and campaigns. Loading-state changes happen with the scheduled preview work.
- The initial task calendar reads the current timezone without resetting the chosen report/date range when API account synchronization later updates that timezone.
- Video facades handle both initial hash links and subsequent hash navigation, with listener cleanup.
- Client logo previews use the Image component with fixed dimensions and `unoptimized`, preserving blob URLs and authenticated image access.

No migrations or dependency additions are required. No real customer emails, live provider syncs, report generation charges or payment operations were invoked by these checks.

## Verification

- Strict repository lint: zero errors / zero warnings.
- Full Vitest run: 5,643 passed, 92 environment/integration tests skipped locally.
- Node script/deployment-tool tests: 40 passed, eight isolated-database tests skipped locally.
- TypeScript and production build without migrations: passed.
- Meta browser workflow: 24 cases across four report types, three viewport widths and Light/Dark, including API failure/retry, campaign/objective/metric choices and transition to review.
- Lifecycle browser workflow: 14 cases at phone/desktop widths for initial/later video hashes, blob-logo previews, client budget refresh, stale-response cancellation, completed-report restoration/cache reload/failure, and CSV alignment scope changes.

The repeatable lifecycle check is `node scripts/check-wizard-lifecycle-browser.cjs`. It needs Playwright plus Chromium supplied by the developer environment; use `NODE_PATH` for an externally installed Playwright and `CHROMIUM_EXECUTABLE_PATH` if necessary. `NRE_BROWSER_OUTPUT` selects the artifact folder. All requests use controlled synthetic responses; no report-generation endpoint is invoked.

Task logs and deployment evidence: `/workspace/nextreport-lint-audit/Results.md`.

## Audit closure

The code/lint checks do not replace real-device and provider delivery checks. Use [the live/mobile checklist](audit-live-acceptance.md), recording the deployed commit, device/browser and result. Mark enabled in-scope items Pass only after observing the expected outcome; keep failures or untested items open. Live Meta/Google permissions, actual inbox arrival and payment settlement cannot be established from local emulation alone.
