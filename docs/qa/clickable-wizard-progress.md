# Clickable wizard progress

Base: main `57859ca2` after PR963.

Every visible stage label is now a keyboard-focusable button with an active-step indication. Backward navigation remains available after loading completes. Forward destinations become enabled when an import, campaign/objective choices, and the required metric selections are ready. Disabled buttons explain that earlier required data must be completed. Content-report flows continue to omit the Metrics stage.

Forward navigation uses the existing campaign save/confirmation and metric confirmation handlers. It cannot start report generation; that remains a separate action. Pending import/generation/navigation disables progress changes.

Validation:
- Eight progress/metric component tests passed.
- Four complete synthetic API wizard flows passed at desktop/mobile widths in light/dark themes, including jumping Campaigns → Review, back to Campaigns, then Metrics → Import → Campaigns, and completing the report flow. An imported campaign lacking required metrics kept Review disabled until the selection was corrected.
- Changed progress component and test passed ESLint. The existing wizard hook has six pre-existing effect-state lint errors and nine warnings; the parent component adds one existing hook warning. Baseline lint was compared before and after; no new diagnostics were introduced.
- Production build, TypeScript, and whitespace checks passed.

Provider/backend responses were mocked. No live reports, campaigns, or messages were changed.
