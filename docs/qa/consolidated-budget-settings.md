# Consolidated budget settings

Base: main `4aa200ef` after PR971.

Client settings now has one Monthly budget & alerts card containing the approved monthly amount, budget tracking/critical-email switch, optional budget-warning emails, and collapsed tolerance controls. The duplicate amount field and template helper in general client details are removed. General details now say Branding & notes. Same-page Edit in Client settings links and verbose saved-preference explanations are gone.

The critical switch reflects the existing policy: enabling it turns on budget tracking and automatic critical emails together. Warning emails are independently optional while tracking is enabled. Disabling tracking preserves the saved warning preference without showing an indeterminate combined checkbox. Backend thresholds, delivery policy and recipients are unchanged.

General client saves omit monthlyBudget when its field is hidden, preventing stale values from overwriting a separately saved budget. Budget metadata refreshes after saved amount/currency/timezone changes without remounting the section. The existing monthly-budget anchor is available in server-rendered markup, so wizard budget links still reach this dedicated section.

Account settings retains its complete Report templates section, organized as a Default design card plus a separate custom-upload/conversion card. The wizard remains the per-report selector; no template assignments or defaults are changed by this reorganization.

Validation:
- Full API integration suite: 488 tests across 67 files passed.
- Focused form/default/budget/monitoring tests: 26 passed; workspace server-render audit also passed.
- Four interactive client-settings cases (desktop/mobile, both themes): one budget input/anchor, no self-link, amount save, independent critical/warning toggles, failed-save rollback, general save without budget overwrite, no overflow or exceptions.
- Four Account template fixture checks retained default selection/save and custom upload in separate cards with no overflow.
- Production compile and TypeScript passed. Changed-file lint has no errors and one existing client-logo img warning. Whitespace checks passed.

Browser requests and email queues used synthetic/mocked data. No live budgets, preferences, templates or emails were changed.
