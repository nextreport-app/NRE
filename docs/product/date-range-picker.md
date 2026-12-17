# Shared date range picker and compact actions

Performance dashboards and wizard range fields share a date picker with a preset rail, two desktop months, one navigable phone month, month/year selectors, range highlighting, editable endpoints, keyboard day navigation, a focus-contained dialog, and Cancel/Update (Apply dates in the wizard). Cancel discards draft changes. Dashboard Update applies the exact selected range through the existing provider refresh path.

Presets: Today, Yesterday, Last 7 days, Last 14 days, Last 30 days, This month, Last month, Maximum, Custom. Unavailable presets are disabled with a reason. Today does not bypass completed-day reporting policies. Search Console retains its three-day lag. Social retains its 30-day comparison window and 90-day combined history; Meta dashboard sections retain 31 days; GA4/Search Console retain 90 days per query. Maximum means the supported request span within available source dates, not unlimited provider history. CSV-based wizard controls retain uploaded date bounds. Existing report-mode and long-range confirmation checks remain active.

Compact CTA styling uses 4px corners, 36px desktop minimum height and 44px phone minimum height. Structural cards, chart controls and calendar day cells retain their own layouts. Single-date and month selectors remain appropriate for scheduled start dates and calendar-month report modes.

Validation includes preset boundary/leap-year/timezone tests; wizard component suites; actual dashboard components at 390px/1200px in light/dark themes; wizard range changes at 320px/390px/1200px; and a mocked complete wizard generation, PPTX download and Drive save flow. No live provider writes or paid AI calls are part of these browser checks.
