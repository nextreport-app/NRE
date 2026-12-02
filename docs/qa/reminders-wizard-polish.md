# Reminder dashboard and report wizard polish

Baseline: `2c8f3426` (main after PR959).

## Behavior

Marking a reminder sent already advanced its recurring schedule correctly. The dashboard continued rendering a non-actionable “up to date” summary, which looked like an uncleared prompt. The dashboard now renders only reminders needing attention. A completed cycle clears immediately, and future cycles remain active and available from the client card. Failed acknowledgements retain the reminder and show a retryable error.

Saved reminder settings now say “Next reminder on”; fresh setup retains “First reminder on”. Recurrence, timezone, email opt-in, and delivery acknowledgement rules are unchanged.

## Presentation

Client Performance and Automate Report links have stronger blue outlines. Campaign metric panels have an icon, clearer names and objective badges, and stronger metric chips. Review and ready screens use subtle background treatments. The six ready-screen actions have distinct blue, indigo, teal, purple, and slate treatments, with readable dark-theme variants.

## Verification

- Production compile: `npx next build --webpack` passed without running database migrations.
- Targeted ESLint and `git diff --check` passed.
- 85 targeted tests passed: 60 reminder/model/API/metric/snapshot tests, 20 workspace/client/report-period regression tests, and 5 campaign metric-panel tests.
- Eight complete synthetic wizard flows passed: API and CSV imports, each at desktop/mobile widths in light/dark themes. Covered campaign selection, metric add/remove, review, and generated ready actions.
- Four dashboard browser cases covered mark-sent clearing, future-cycle hiding, next-cycle attention, and failed acknowledgement/retry.
- Four reminder-settings browser cases covered weekly/fortnightly/monthly settings, legacy conversion, date/time controls, opt-in, pause, acknowledgement, and errors across desktop/mobile and both themes.
- 390 fixture layout checks (39 pages, five widths, two themes) passed with no horizontal overflow; computed client CTA borders were checked.

Browser checks used real components/hooks with synthetic data and mocked provider/backend boundaries. No production clients were modified, and no real reports or emails were sent. Live Meta, Google Drive, and email delivery were not exercised.
