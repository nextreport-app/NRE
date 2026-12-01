# Public page readability and visual consistency

Scope: `/how-it-works`, `/help/download`, `/book-demo`, `/pricing` and `/contact`. Baseline: `3d86460e` (merged homepage color polish).

`marketing-detail.css` is scoped to `.nre-marketing-detail`; importing it on multiple routes cannot restyle the workspace. Shared body text uses dark slate at medium weight in light appearance and pale slate in dark appearance. Section headings, labels, form surfaces, borders, rounded CTAs and decorative SVG icons follow one treatment. The pricing comparison retains its internal horizontal scroll on mobile. Existing content, metadata, video configuration, field validation, enquiries and checkout behavior are preserved.

The homepage “your first deck” emphasis returns to brand blue. The hero title color swap and previous homepage improvements remain intact.

## Checks

Build with `npx next build --webpack`, which avoids the migration command in `npm run build`. Run `scripts/qa/check-marketing-detail.cjs` with `NRE_QA_URL` and optional `NRE_QA_OUTPUT`; Playwright can be supplied through `NODE_PATH`. It checks all five routes in both appearances at 320, 390, 768, 1024 and 1440px, including computed text colors/weights, form labels and keyboard focus, billing interval controls and FAQ expansion. It does not submit an enquiry, send mail or start checkout.

The broader `scripts/qa/check-marketing-appearance.cjs` covers homepage invariants and public route/theme consistency. Forms are reviewed with local dummy values; production user data and account actions are not required.

Verified: production build including TypeScript, targeted ESLint, 109 tests, 50 detail-page route/theme/width checks and 40 broader public URL/theme checks passed. No overflow or client exceptions were found. Computed text-contrast review of the five pages in both appearances found no remaining failures; the embedded dark wizard explicitly retains light text. Desktop/mobile screenshots were inspected, with cookie overlays dismissed and scrolling reset before capture. External video posters remain dependent on YouTube CDN availability; video IDs and playback behavior were not changed.

## Shared footer color

Baseline `9cc55d1a`. The shared footer now uses a pale blue link area (`#edf4fe`) and navy utility band (`#0b285a`), with a darker blue link area in dark appearance. Copyright and controls sit in a full-width band while retaining the same aligned content width. Links, labels, logo and theme/language controls use contrasting colors and visible focus. The change covers public and authenticated layouts; shared browser reports continue to omit the footer. Links, copy and control behavior are preserved.

Footer verification: production build including TypeScript, targeted ESLint and 59 regression tests passed. Forty fixture checks cover public, client, account and billing footers in both appearances at 320/390/768/1440px. Desktop/mobile screenshots reviewed; public-page contrast and theme/language controls also checked without any account mutations.

## Public page section refinements

Baseline `a40b1a04`. Remove the animated “Wizard flow preview” from How It Works and the “From a Meta CSV to a client deck” film from Book a Demo. Both pages retain their main walkthrough video. Product feedback is the final Contact page section after the form, immediately before the shared footer; its directional copy now refers to the form above.

The pricing comparison keeps the same three plans, nine feature rows and limits. Navy headers, alternating surfaces, an Agency column accent, included check indicators and Beta tags improve scanning. A horizontally scrollable, keyboard-focusable region retains native table headers and anchors feature labels on small screens. The mobile scroll hint explains the horizontal comparison.

Verified: production build including TypeScript, targeted ESLint, 109 tests and 50 page/theme/width browser checks passed. Assertions cover removed sections, retained main walkthrough headings, feedback order, table structure/status counts and sticky feature labels while scrolling at 320px. Existing pricing toggles, FAQs and form-focus checks passed without submissions or checkout. Both themes were checked at 320/390/768/1024/1440px with no overflow or client exceptions. Computed contrast review found no failures; desktop/mobile screenshots reviewed.
