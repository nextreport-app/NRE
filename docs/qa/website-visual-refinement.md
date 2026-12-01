# Website and workspace visual refinement

## What changed

- Shared light-theme text tokens now use near-black headings and stronger supporting text across public pages, authentication, guides, account settings and the workspace. Public navigation uses larger semibold labels and an accessible current-page marker.
- The hero has a shorter headline, four essential sample metrics and a softer report frame. The hero, sample carousel and About page share Light/Dark preview controls that follow website appearance initially. A preview choice is local to the example; it never changes website appearance, report defaults or generated reports.
- Six feature cards use shorter copy, larger icons with tinted backgrounds, consistent borders and clearer spacing. Pricing has three scannable plan summaries. Sample-report and workflow introductions are shorter; the current video URL and configuration remain unchanged.
- Live activity uses readable green text and a brighter pulsing dot. Reduced motion disables the pulse. Real counts and their refresh logic remain unchanged.
- The sample no longer implies automatic campaign budget changes. Read-only access, approval before sending and Beta limitations remain explicit.

The Salesforce reference URL was blocked by the environment's network policy. It was not visually inspected or copied.

## Validation

- Production build via `npx next build --webpack` (without database migrations), TypeScript and targeted ESLint.
- 84 tests covering route theme initialization/migration, rendered pages, Meta launch claims, video configuration, shared-report presentation and SEO.
- 39 safe rendered pages × light/dark × 390/768/1024/1440px: 312 layout checks. A tablet-width hero glow overflow was found and corrected. Final sweep found no page overflow or text contrast below 4.5 in the fixture audit.
- Built-app Chromium: 40 public/auth/help/404 URL and theme combinations with no client-side exceptions. Preview Light/Dark controls retain sample numbers and leave website storage unchanged; all four sample slides work in both designs. Desktop/mobile screenshots were inspected.
- Synthetic activity fixture: focus refresh updates the counter, both themes keep Live visible and reduced motion stops animation.

Workspace/admin pages were rendered with fixture accounts. Real authentication, OAuth, email, billing and report generation were not exercised or changed. Static fixtures cannot cover every dynamic or embedded state; screenshots from the local built app were also reviewed.

## Repeat the interactive check

Start a local production build, then run:

```sh
NRE_QA_URL=http://localhost:3215 node scripts/qa/check-marketing-appearance.cjs
```

This check requires Playwright and Chromium. `CHROMIUM_PATH` overrides the Chromium executable and `NRE_QA_OUTPUT` selects the screenshot/output directory (default `/tmp/nre-visual-review`). It opens a fresh browser context and does not sign in or mutate application data.
