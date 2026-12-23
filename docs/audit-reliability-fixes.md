# Audit reliability fixes

This change addresses the eight findings from the December 2026 workflow audit. It keeps the existing reporting layout and opt-in delivery behavior.

## Behavior changes

- Editing automation restores the saved start date, time and repeat interval. Content/recipient edits keep its pending occurrence. An intentional time/frequency change recalculates the next occurrence, retaining the recurrence anchor. New starts and deliberately changed start dates must be in the future.
- Client creation sends a stable UUID for the current form. The server derives an owner-scoped client identity and recovers a committed create before checking the remaining capacity. Concurrent retries count one client and one creation. Edits made during recovery update that client through the normal owned PATCH route.
- New wizard automations have independent identities. A seven-day schedule and a fourteen-day schedule can coexist. Retrying the same save returns its original schedule; changing the contents of an already committed create request returns a conflict instead of overwriting it.
- Edit and pause/resume actions target the selected schedule ID. Frequency labels use the saved interval rather than a storage slot.
- A shared 45-second browser deadline bounds the affected reads and saves, including response bodies. It preserves caller cancellation and does not automatically retry writes. Compass also exposes Cancel, retains failed/cancelled questions and clears a submitted draft only after success.
- Onboarding dismissal restores its button after a failed request. Compass daily settings expose a retry action when their initial read fails.
- English public copy describes Report Desk, maintenance tasks and Report Library. It no longer promotes the hidden manual-preservation feature. Existing emailed snapshots are retained.
- Weekly date tests now check the selected named-month range and concise duration. The wizard browser check uses current profile/design responses and controls, covering four report types at desktop and mobile widths without generation.

## Data compatibility

No database migration is required. Existing clients, schedules, reports and deliveries are not rewritten.

The old `ReportSchedule.cadence` text column and its unique index are retained for legacy API compatibility. A new wizard schedule stores `schedule:<id>` in that legacy slot; `settingsJson.cadence` remains the actual recurrence, as it already was for the scheduler. Modern actions update the schedule by its primary ID. Readers that previously used the storage slot now use the saved settings.

Client and schedule retry identities are scoped to the signed-in owner (and client for schedules). Form request keys persist for retries in that mounted form; reopening a fresh form creates a new intent. No account-name uniqueness restriction is added.

Use this revision or newer to edit/pause independently created schedules. An older application can read their saved settings, but its cadence-based edit/toggle logic cannot reliably manage multiple schedules. Normal deployment startup rollback occurs before users create such new schedules; a later manual rollback needs an operator review of affected automation first.

## Validation

The release checks include:

- Full Vitest suite, plus targeted schedule timing and request-identity assertions.
- Disposable local PostgreSQL checks for concurrent retries, plan capacity, independent automations, owned edits, maintenance tasks and automation links.
- Chromium checks for failed/retried client creation, saved automation timing, Compass failure/cancel/deadline behavior, onboarding recovery and Content Coach save recovery at 1280 and 390 pixels.
- API import → campaigns/objectives → metrics → generate-stage navigation for weekly, monthly, comparison and daily tables at 1440 and 390 pixels. All provider responses are intercepted; no reports are generated.
- Two independently authenticated browser contexts against the local production build and test database, including country/timezone defaults, local client creation and signing out one context without invalidating the other.
- TypeScript, lint, production build and the existing Hostinger deployment-tool checks.

Tests use invented users/clients and a local database. They do not send client emails, invoke paid models, perform live advertising syncs or change production data. Live Meta discovery, the production proxy's country headers, inbox delivery and real production latency remain separate acceptance checks.
