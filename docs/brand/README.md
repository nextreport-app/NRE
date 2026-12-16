# NextReport — Layered Cut Paper identity (gradient concept 02)

The approved mark is concept **02 Layered Cut Paper**: a solid blue report silhouette with a chamfered top-right corner and two rounded slots open to the right edge. The upright silhouette has a 46:56 width-to-height ratio matching the selected concept. The two slots are explicitly white so they remain bright on dark browser tabs and backgrounds. This is the original Cut Paper concept, without an N monogram.

- Icon gradient: azure `#17b4ff` → blue `#0874f9` → indigo `#2525b8`, with a lighter blue corner facet; wordmark lettering remains navy `#0b285a` on light surfaces and white on dark surfaces.
- Shared vector geometry and unchanged wordmark outlines live in `src/lib/brand-artwork.json`.
- `BrandWordmark` renders the same geometry in website headers, footers and shared report branding.
- SVG and transparent PNG wordmarks include normal and inverse palettes; emails use these exported assets.
- Legacy logo URLs, SVG/PNG favicons, Apple touch icons and both 16/32/48px ICO copies use the same symbol.

Run `node scripts/regenerate-brand-icons.mjs` to regenerate all exports. Metadata uses `?v=layered-cut-paper` icon URLs to refresh browser caches. Preserve the lockup aspect ratio and the existing Inter ExtraBold wordmark outlines; the font license is in `Inter-OFL.txt`.

Customer-uploaded agency/client logos remain separate from the NextReport identity.

The lockup uses optical alignment against the capital letter height rather than centering on descenders. `lockup.iconX` removes the standalone icon’s horizontal safe area, `iconY` raises the mark, and `textOffset` sets a consistent visible gap. Standalone icons keep their centered square canvas and safe area. Change this shared geometry and regenerate exports together; do not offset individual website headers with CSS.
