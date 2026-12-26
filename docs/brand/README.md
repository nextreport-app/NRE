# NextReport Balanced identity

The approved B wordmark keeps the original uploaded letter outlines and
capitalization. The chart replaces the only lowercase **o**. Its upper right
segment is orange `#EB5638` and both remaining segments are blue `#1769D2`.
The nine letter paths use a 3.4 unit stroke in the same colour as their fill.
Both change together on dark pages and on independently themed shared reports.

## Source artwork

- `public/brand/nextreport-wordmark.svg` is the black wordmark.
- `public/brand/nextreport-icon.svg` is the full-size symbol.
- `public/favicon.svg` is the drawing for browser tabs. Its 1.25 px gaps at
  16 px remain visible after rasterisation. Keep this separate small drawing.

Run `node scripts/regenerate-brand-icons.mjs` to refresh the inline artwork,
the transparent black and white wordmarks, the PNG sizes, legacy aliases and
the public ICO file and the neutral report preview. Keep the ICO in public only.
A framework favicon overrides the saved branding of white-label shares. The inverse PNG has white lettering for dark email headers and
the social preview. The ICO embeds the same 16, 32 and 48 px PNGs served by the
site. Update the version in `src/lib/brand-assets.ts` when publishing new artwork
so browser and email caches request it. Run
`npx vitest run src/lib/__tests__/brand-assets.test.tsx` to check the exports.

Run `node scripts/export-social-brand-pack.mjs [OUTPUT_DIRECTORY]` to prepare
profile images, covers and transparent masters. Default output is outside the
repository under `/workspace/exports/nextreport-refined/social-upload-pack`.
Profile crops keep the icon inside a circular safe area. Covers keep the
wordmark away from likely lower-left avatar overlap; actual cropping differs by
device, so inspect each platform's upload preview. Instagram has no dedicated
profile-cover upload. LinkedIn company/personal and Reddit profile/community
formats are provided separately. Export sizes are recommended canvases rather
than assertions of current mandatory platform specifications.

Customer-uploaded agency/client logos remain separate from the NextReport identity.
