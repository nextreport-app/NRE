# Wizard account calendar, previous-month defaults, and accents

Based on main `906105d6` after PR961.

## Findings and changes

CSV export guidance already uses the saved client IANA timezone, rather than the viewer's timezone or yesterday's report date. Meta API import reads account metadata and aligns the saved client timezone to it. An open instructions panel did not periodically refresh its calendar message. It now refreshes every minute and when the window regains focus, and shows the account-calendar date plus timezone explicitly. A CSV-only client uses its saved timezone; the screenshot alone cannot prove the live Meta account's timezone.

Previous-month facts from a new active import were resolved against an old saved selection with the current campaign list treated as already known. New names therefore appeared unchecked. The read endpoint now uses the prior stored campaign universe (or the last checkbox snapshot) to identify new names, selects new campaigns at or above the existing 10-unit threshold, and keeps sub-threshold defaults and deliberate exclusions. Checkbox edits save both selected and known campaign names in the existing JSON text field. Legacy JSON arrays remain readable. Where neither a snapshot nor the prior file is available, legacy exclusions are preserved rather than guessed.

Report-format cards have stronger tinted borders and a restrained glow on their existing icons. Campaign section markers use decorative selection/target icons instead of numbers. Cover budget and branding have separate mint/lavender treatments, including dark variants.

## Validation

- 81 targeted tests passed, including account-midnight boundaries, new campaign defaults, explicit exclusions, legacy selection parsing, scoped previous-month totals, and API ownership.
- Browser clock test crossed Chicago midnight: December 1 guidance became December 2 guidance without reload, and the displayed timezone/date updated.
- Eight synthetic API/CSV wizard flows covered desktop/mobile in both themes, through ready; four additional API runs asserted optional-panel colors.
- Targeted ESLint and diff whitespace checks passed.
- Production Next compile and TypeScript passed; database migrations were not run.

All browser/API fixtures used test data and mocked provider/storage/database boundaries. No production account settings, checkbox selections, reports, or emails were changed.
