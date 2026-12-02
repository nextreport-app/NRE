# Client settings hierarchy

Client details opens first, followed by connections and monthly budget/alerts. Recent reports, optional previous-month data, notification destinations, and client actions follow. Duplicate/Delete remain the existing confirmed actions, outside the client-details form at the bottom.

Section icons are decorative and flat. Subtle gradients are scoped to client settings with dark variants. Disclosure headings remain keyboard-operable; existing deep links still open their containing panel. Account template management and wizard selection are unchanged.

One budget switch saves both tracking and warning-email preferences together. Critical emails remain automatic while tracking is enabled. Existing tracking-only configurations display an indeterminate switch until changed; loading settings never writes preferences. Campaign-performance email preferences remain separate.

Validation:
- 67 test files / 488 tests passed.
- TypeScript and targeted ESLint passed.
- Mocked browser checks at 1440px and 390px, light/dark: budget save, combined on/off payloads, failed-save rollback, existing partial configuration, no preference writes on load, and client detail saves cannot overwrite the dedicated budget.
- Rendered client-page checks at 320/390/768/1440px, light/dark: section order, details initially open, actions only at bottom, disclosure interaction, flat icons, no horizontal overflow. Screenshots reviewed.
- Production webpack build passed.

No real client records, provider connections, alerts, or reports were changed during validation.
