# Homepage studio redesign

## Rollback checkpoint

The exact pre-redesign homepage is preserved in Git at `5492ba4bc4eb5a235d4c6636bc2a0bf2dacf2ca2`. That version includes the option B logo, the former headline, the dark eight-metric example and the previous backgrounds. Reverting this PR's merge restores that state. The redesign stylesheet is separate (`src/app/homepage-studio.css`) and scoped to `.nre-homepage-studio`, so it does not restyle authenticated pages or other marketing routes. If only the visual design is rolled back, the newly approved headline can be kept separately.

The refinement checkpoint is `d2385b69902399e1098a8304c9a7144a5afa9964` (the merged studio design). Reverting the refinement commit restores that version without removing the studio redesign.

## Final direction

- Exact headline: “Generate client reports in minutes. Automate the next one.” In light appearance, “client reports in minutes.” is dark navy; “Generate” and “Automate the next one.” use the existing brighter blue. Dark appearance uses the corresponding readable light palette.
- Hero subtext: “Performance at a glance across Meta Ads, GA4 and Search Console. Create branded reports and schedule drafts for review before sending.” Eight sample values, report designs, pricing removal and video configuration are preserved. The hero eyebrow lists Meta Ads, GA4 and Search Console rather than restricting the audience to agencies. Google Ads reporting is not advertised as launched.
- A subtle pale blue CSS glow sits behind the HTML product composition. Hero copy aligns near the top of the illustration, reducing unused space. The report figures remain selectable HTML; floating cards illustrate connected data and review-before-sending without displaying actual account state.
- Six original decorative SVG panels illustrate reporting, performance, budgets, website traffic, scheduling and branding. Feature copy is unchanged. The agency pilot is a compact horizontal strip that stacks on small screens. Homepage CTAs use rounded pill shapes; Request a demo and Contact us share a visible 2px blue outline.
- Typography, feature cards, video presentation, workflow steps, sample report and enquiry/CTA sections form a coherent homepage composition. Both site themes, small screens and existing navigation/carousel/form behavior remain supported.
- The supplied Salesforce screenshot informed hierarchy, spacing and dimensional composition; Salesforce logos and proprietary product artwork are not reused.

## Verification

Use `npx next build --webpack` to build without invoking production database migrations. `scripts/qa/check-marketing-appearance.cjs` verifies the exact headline, blue emphasis, unchanged subtext and metrics, dark-only examples, removed homepage pricing, carousel navigation and mobile menu. It also checks hero placement, the subtle background, matching CTA outlines, six decorative feature panels and compact desktop pilot height. Route fixtures use safe accounts; no production login, OAuth, report generation, email or billing action is required.

The studio/refinement checks passed: production build, TypeScript, targeted ESLint, 79 regression tests, 312 fixture route/theme/width layout checks and 40 built-app URL/theme checks with no client exceptions. Additional 320px smoke check passed. Full-page desktop and mobile screenshots were inspected. The requested headline colors and unchanged subtext/metrics are asserted by the browser script. Embedded video provider content/posters depend on external network access; the video IDs and embed behavior were not changed. Private pages in the fixture sweep use mocked accounts; no production data or external messages were modified.


## Homepage color and callout polish

Swap the hero title colors, use the shared heading palette for “your first deck” (the later navy brand theme supersedes the earlier emphasis colors), and remove the redundant note beneath the sample download button. Preserve the sample introduction and all other wording. The time-saving statement sits in a compact bordered gradient callout with a decorative clock, while the pilot heading inherits the shared font and uses the same semibold weight as other section headings. Refinement baseline: `95f42f89`.

Color/callout verification: production build (including TypeScript), targeted ESLint, 79 regression tests and 40 built-app URL/theme checks passed. Both appearances were checked at 390, 768, 1024 and 1440px, with an additional 320px overflow check. Browser assertions verify both hero colors, current bottom headline emphasis, removed note and matching pilot font/weight. Desktop and mobile screenshots were reviewed.

## Compact homepage sections

Baseline `5175032c`. The three-move overview uses a compact header/link and a semantic ordered list with smaller inline number markers. It measures about 244px on desktop and stacks on mobile. The sample download is a pale blue panel with a decorative report illustration; the time-saving statement is a borderless icon-and-text note, replacing the previous repeated rounded-card treatment. Copy, download URL and walkthrough URL are preserved.

The entire live activity strip is omitted from the homepage, including its initial social-proof stats fetch. Its reusable component and backend stats remain available for future use; report generation and telemetry are unchanged.

Verified: production build including TypeScript, targeted ESLint, 79 regression tests and 40 built-app URL/theme checks passed. Browser checks assert three steps, compact desktop/mobile geometry, the preserved download link, a borderless time-saving note and the absent live strip. Both appearances were checked at 390/768/1024/1440px, plus a 320px overflow smoke check. Full-page and section screenshots were reviewed on desktop and mobile.

## Compact preview and combined sample section

Baseline `75f3337b`. Reduce the report-preview heading, stage margins, outer padding, frame width/padding and reserved slide height while preserving all four dark report examples and their data. Slide dots and the current-slide label now share a compact row; navigation targets remain 44px. The initial desktop preview section measures about 627px.

The sample download and time-saving message now share one section and one pale blue panel. The savings note sits within the sample content, and no standalone savings section or dividing rule remains. Mobile uses the full panel width for paragraphs rather than leaving an empty illustration column. Copy, download URL, brand theme, hero and other sections remain unchanged.

Verification includes the production build with TypeScript, targeted ESLint and 79 passing tests. The browser appearance script checks the combined section structure, absent dividers, compact preview height, all four slides, preserved metrics/copy and both site appearances at 390/768/1024/1440px. A separate 320px overflow smoke check and desktop/mobile screenshot review cover the final layout.


## Approved generate / automate hero copy

Baseline `cb3a7912`. Apply the approved title and subheadline above, emphasize “client reports in minutes.” in navy, and use a slightly smaller desktop title size so the longer copy wraps cleanly. Preserve the connected-nodes icon, report-sheet branding, buttons and all sample figures.

Hero copy verification: production build including TypeScript, targeted ESLint, 79 tests and 40 built-app URL/theme checks passed. Assertions cover the exact approved title/subheadline, navy target phrase, blue surrounding text and unchanged sample metrics. Desktop/mobile screenshots and both appearances at 390/768/1024/1440px were reviewed.
