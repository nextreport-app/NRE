# Website and workspace visual refinement

## What changed

- Shared light-theme text tokens now use near-black headings and stronger supporting text across public pages, authentication, guides, account settings and the workspace. Public navigation uses larger semibold labels and an accessible current-page marker.
- The hero retains the short headline and restores all eight original illustrative metrics. Marketing examples use the dark report design in either website theme, with no preview toolbar or Light/Dark switch. Values are smaller: hero metrics use 18px desktop/16px mobile, while carousel metrics use 16px/14px. Real report-template settings remain independent.
- Six feature cards use shorter copy, larger icons with tinted backgrounds, consistent borders and clearer spacing. Homepage pricing is removed; navigation and the dedicated Pricing page remain available. Sample-report and workflow introductions are shorter; the current video URL and configuration remain unchanged.
- Homepage backgrounds use blue/lilac gradients, curved transitions, framed workflow steps and a mint enquiry area. Decorative shapes are clipped inside their sections.
- Live activity uses readable green text and a brighter pulsing dot. Reduced motion disables the pulse. Real counts and their refresh logic remain unchanged.
- The sample no longer implies automatic campaign budget changes. Read-only access, approval before sending and Beta limitations remain explicit.

The Salesforce reference URL was blocked by the environment's network policy. It was not visually inspected or copied.

## Validation

- Production build via `npx next build --webpack` (without database migrations), TypeScript and targeted ESLint.
- 84 tests covering route theme initialization/migration, rendered pages, Meta launch claims, video configuration, shared-report presentation and SEO.
- 39 safe rendered pages × light/dark × 390/768/1024/1440px: 312 layout checks. A tablet-width hero glow overflow was found and corrected. Final sweep found no page overflow or text contrast below 4.5 in the fixture audit.
- Built-app Chromium: 40 public/auth/help/404 URL and theme combinations with no client-side exceptions. Both website themes retain dark examples and all eight original hero metrics; preview controls and homepage pricing are absent, and all four sample slides work at every tested width. Desktop/mobile screenshots were inspected.
- Synthetic activity fixture: focus refresh updates the counter, both themes keep Live visible and reduced motion stops animation.

Workspace/admin pages were rendered with fixture accounts. Real authentication, OAuth, email, billing and report generation were not exercised or changed. Static fixtures cannot cover every dynamic or embedded state; screenshots from the local built app were also reviewed.

## Repeat the interactive check

Start a local production build, then run:

```sh
NRE_QA_URL=http://localhost:3215 node scripts/qa/check-marketing-appearance.cjs
```

This check requires Playwright and Chromium. `CHROMIUM_PATH` overrides the Chromium executable and `NRE_QA_OUTPUT` selects the screenshot/output directory (default `/tmp/nre-visual-review`). It opens a fresh browser context and does not sign in or mutate application data.
