# NextReport — report-sheet identity (option B)

This is option B from the latest simple-logo concept board: a blue report-sheet symbol beside a single-color NextReport wordmark. It replaces the earlier wordmark-only / N favicon identity.

- Primary blue: `#1769d2`; light-surface lettering: navy `#0b285a`.
- The wordmark is entirely navy on light surfaces, including the x. Dark surfaces use light/inverse lettering with the same blue sheet icon.
- `public/brand/nextreport-wordmark.svg` and `.png`: transparent primary lockup, including the icon.
- `nextreport-wordmark-inverse.svg` / `.png`: white lettering with the blue sheet icon for permanently dark surfaces.
- `nextreport-icon.svg` and `nextreport-icon-{16,32,180,512}.png`: matching report-sheet favicon, touch and app icons.
- `src/components/brand-wordmark.tsx`: accessible, font-independent inline vector shared by public navigation, account navigation, footer, authentication and permitted NextReport report headers.
- Email headers use matching PNG lockups with correct aspect-ratio attributes and alternate text. No existing messages are resent. Customer-logo and hidden-branding rules remain unchanged.

The report sheet uses a thick blue outline, folded corner and two short lines so it remains recognizable at favicon size. Its white paper interior stays clear against light and dark browser chrome. The lettering uses the existing Inter ExtraBold outlines (weight 800, optical size 32), with custom spacing. The source font's SIL Open Font License is included in `Inter-OFL.txt`.

Preserve the lockup aspect ratio. Shared outlines, icon geometry and spacing live in `src/lib/brand-artwork.json`, consumed by the React component and export generator. Run `node scripts/regenerate-brand-icons.mjs` to regenerate SVG/PNG exports, legacy logo paths and the matching 16/32/48px ICO copies in `public/favicon.ico` and `src/app/favicon.ico`. Metadata uses versioned icon URLs to refresh browser caches.

Baseline: `9ac3511d`. Verification covers transparent image dimensions, ICO frame decoding, matching favicon copies, accessible vectors, email output and customer-branding rules, plus responsive light/dark browser checks.

Verified: production build including TypeScript, targeted ESLint and 75 tests passed, including asset exports, ICO decoding, email markup and customer-branding rules. A fixture sweep passed 390 page/theme/width checks with no overflow; the built app passed 40 public URL/theme checks. Five favicon metadata links served successfully with refreshed URLs. Reviewed desktop/mobile navigation, inverse lettering and actual 16/32px icons. No account data was changed and no emails were sent.
