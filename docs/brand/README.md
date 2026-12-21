# NextReport — refined donut identity

The approved wordmark uses the original uploaded letter outlines, with a circular
blue/orange donut replacing the lowercase **o** in NextReport. Preserve the font
outlines and capitalization; the donut is part of the word, not a separate symbol
beside an additional o.

The refinement uses three equal ring segments with equal radial gaps at 12, 4
and 8 o'clock. The upper-right segment is orange `#eb5638`; the remaining two are
blue `#1769d2`. Lettering stays black `#000000`. The old tiny orange segment and
incidental edge outlines are removed. The standalone icon has a transparent
centre and square canvas with safe margins.

The wordmark donut has a 128-unit visible diameter, a slightly stronger ring,
and optical overshoot around the lowercase height. The original r/t outlines
are shifted left by six viewBox units to balance the p–donut–r spacing. All
other letter outlines and positions remain unchanged.

Canonical vector sources are `public/brand/nextreport-wordmark.svg` and
`public/brand/nextreport-icon.svg`. Run `node scripts/regenerate-brand-icons.mjs`
to update the shared `src/lib/brand-artwork.json`, website/email PNGs, favicon
PNGs and both ICO copies. The historical `inverse` exports preserve black
lettering with a white backing, matching the website's dark-theme treatment.
Favicons use the `donut-refined-v2` metadata query to refresh browser caches.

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
