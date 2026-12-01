# Homepage studio redesign

## Rollback checkpoint

The exact pre-redesign homepage is preserved in Git at `5492ba4bc4eb5a235d4c6636bc2a0bf2dacf2ca2`. That version includes the option B logo, the former headline, the dark eight-metric example and the previous backgrounds. Reverting this PR's merge restores that state. The redesign stylesheet is separate (`src/app/homepage-studio.css`) and scoped to `.nre-homepage-studio`, so it does not restyle authenticated pages or other marketing routes. If only the visual design is rolled back, the newly approved headline can be kept separately.

The refinement checkpoint is `d2385b69902399e1098a8304c9a7144a5afa9964` (the merged studio design). Reverting the refinement commit restores that version without removing the studio redesign.

## Final direction

- Exact headline: “Automate reporting for clients in minutes.” The phrase “Automate reporting” is blue.
- Existing hero subtext, eight sample values, report designs, pricing removal and video configuration are preserved. The hero eyebrow lists Meta Ads, GA4 and Search Console rather than restricting the audience to agencies. Google Ads reporting is not advertised as launched.
- A subtle pale blue CSS glow sits behind the HTML product composition. Hero copy aligns near the top of the illustration, reducing unused space. The report figures remain selectable HTML; floating cards illustrate connected data and review-before-sending without displaying actual account state.
- Six original decorative SVG panels illustrate reporting, performance, budgets, website traffic, scheduling and branding. Feature copy is unchanged. The agency pilot is a compact horizontal strip that stacks on small screens. Homepage CTAs use rounded pill shapes; Request a demo and Contact us share a visible 2px blue outline.
- Typography, feature cards, video presentation, workflow steps, sample report and enquiry/CTA sections form a coherent homepage composition. Both site themes, small screens and existing navigation/carousel/form behavior remain supported.
- The supplied Salesforce screenshot informed hierarchy, spacing and dimensional composition; Salesforce logos and proprietary product artwork are not reused.

## Verification

Use `npx next build --webpack` to build without invoking production database migrations. `scripts/qa/check-marketing-appearance.cjs` verifies the exact headline, blue emphasis, unchanged subtext and metrics, dark-only examples, removed homepage pricing, carousel navigation and mobile menu. It also checks hero placement, the subtle background, matching CTA outlines, six decorative feature panels and compact desktop pilot height. Route fixtures use safe accounts; no production login, OAuth, report generation, email or billing action is required.

Final checks passed: production build, TypeScript, targeted ESLint, 79 regression tests, 312 fixture route/theme/width layout checks and 40 built-app URL/theme checks with no client exceptions. Additional 320px smoke check passed. Full-page desktop and mobile screenshots were inspected. The exact blue headline and unchanged subtext/metrics are asserted by the browser script. Embedded video provider content/posters depend on external network access; the video IDs and embed behavior were not changed. Private pages in the fixture sweep use mocked accounts; no production data or external messages were modified.
