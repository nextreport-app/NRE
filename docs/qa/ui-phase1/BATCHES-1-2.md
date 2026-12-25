# NextReport · Batches 1 and 2

Local comparison against 812f5bfe, with application code identical to d60104ad before these fixes. No production changes.

|Area|Change|Checks|
|---|---|---|
|01 Report Desk|Light and dark styles are mutually exclusive. The form toggle is at least 44px tall.|Client label 1.02 → 12.74 and instructions 1.88 → 6.89 against the dark surface. Checked closed, open and selected-client states.|
|03 Contact and Book demo|Reduced specificity lets the global phone sizing rule apply. Text entry at 390px increased from 15px to 16px. Desktop remained 15px.|Both themes and both pages. Confirmation of actual iOS zoom behaviour requires physical Safari.|
|04 Workspace navigation|Below 440px the logo remains the Home link. Four work areas share the next row. Multiword labels can use two lines inside the same target. Navigation scales from 12–14px. Menus inherit the workspace font and scroll within short screens.|Checked five languages at 12 widths from 320 to 1280. Checked touch, keyboard opening, Escape focus return, account and notification panels, and links to Home and Reports.|
|06 Heading order|Footer column titles and pricing plans are h2. Visual classes retained.|Targeted axe checks on login, pricing, Report Desk, wizard and deferred report screens.|

## Regression record

- Local Next webpack production build and ESLint passed. 150 tests across 15 Vitest suites passed. The synthetic static renderer emitted React list-key warnings. No page exceptions were captured in the final Chromium run.
- 64 Chromium layout cases across 11 pages and two themes. Viewports varied by route. No page overflow or targeted check failures. 44 of those cases had nine selected axe rules checked at 390 and 1440px. Browser emulation only. This is not a full accessibility or cross-browser sign-off.
- Reproduce offline layout assertions with Playwright and Chromium available. Use a synthetic fixture directory and set CHROMIUM_EXECUTABLE_PATH to the installed browser when needed.

```sh
export NRE_VISUAL_AUDIT_DIR="$(mktemp -d)"
npx vitest run src/components/__tests__/workspace-visual-audit.test.tsx
node scripts/check-workspace-layout.cjs
```

Remaining Phase 1 issues are 02, 05, 07, 08 and 09. Revalidate on the target service after a separately approved deployment.
