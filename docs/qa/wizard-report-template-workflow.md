# Report template workflow

Base: main `72f72cb6` after PR970.

## Behavior

Account settings is the single place to manage built-in defaults and custom template uploads/conversion/approval. The standalone client Report design editor is removed; existing stored assignments remain intact. Old helper text, approved-template links, and future conversion messages now point users to report creation and Review & generate.

Review & generate has one Report template selector immediately above Generate. Dark, Light, and available approved custom templates apply to the current report without updating client/account defaults. The initial choice preserves the client's existing built-in/custom assignment. Completed-report snapshots retain the choice. The selected design also travels with an automation's saved wizard options so its future reports match the sample; older automations retain their default behavior.

Manage or upload templates opens Account settings in a new tab. The original wizard remains mounted with its imported source, campaigns, metrics, dates, and selection intact. Returning refreshes the approved-template list without replacing the user's choice. Uploads cannot be used before conversion and approval. Unavailable saved designs block generation until the user explicitly chooses another; failed metadata loading supports Retry. A pending generation keeps its original design.

## Server handling

Generation accepts a strictly validated optional reportDesign field. All Meta generation branches pass it to guarded capacity admission. Admission resolves only approved, active templates owned by the authenticated user and freezes the asset ID/base variant on the report in the existing transaction. Built-in selection explicitly clears a custom assignment only for that report. Invalid input or unavailable/foreign templates fail rather than falling back. No schema changes or migrations are needed. Scheduled generation revalidates its selected design through the same admission path.

## Validation

- 200 tests across 23 suites passed: selection parsing, HTTP forwarding/rejection, admission ownership/approval/snapshot rules, template rendering/loading, conversion workflow, saved report snapshots, and automation option/worker propagation.
- Eight normal synthetic API/CSV wizard flows at desktop/mobile widths in light/dark themes passed. Covered existing custom default, Light selection, Account popup, refreshed approved custom list, state preservation, stage review navigation, and the exact design in generation requests; no client design PATCH occurred.
- Four weekly automation sample flows confirmed the chosen design in saved automation configuration across both themes/widths.
- Additional browser checks covered metadata error/retry, unavailable saved designs without silent fallback, and explicit built-in recovery.
- Production build and TypeScript passed. New/changed isolated components/helpers pass lint; existing wizard-hook lint diagnostics were compared against main. Whitespace checks passed.

All provider, conversion-approval, backend, storage, and delivery boundaries in browser checks used synthetic fixtures. No live clients, defaults, budgets, report schedules, template uploads, reports, or emails were changed. Browser state preservation was tested with the original wizard tab kept open; this does not introduce unfinished-report recovery after closing/reloading it.
