# NextReport — Cut Paper identity (concept 10)

The approved mark is concept **10 Cut Paper**: a solid blue report silhouette with a chamfered top-right corner and two rounded slots open to the right edge. The upright silhouette has a 46:56 width-to-height ratio matching the selected concept. The two slots are explicitly white so they remain bright on dark browser tabs and backgrounds. This is the original Cut Paper concept, without an N monogram.

- Icon blue: `#1769d2`; wordmark lettering remains navy `#0b285a` on light surfaces and white on dark surfaces.
- Shared vector geometry and unchanged wordmark outlines live in `src/lib/brand-artwork.json`.
- `BrandWordmark` renders the same geometry in website headers, footers and shared report branding.
- SVG and transparent PNG wordmarks include normal and inverse palettes; emails use these exported assets.
- Legacy logo URLs, SVG/PNG favicons, Apple touch icons and both 16/32/48px ICO copies use the same symbol.

Run `node scripts/regenerate-brand-icons.mjs` to regenerate all exports. Metadata uses `?v=cut-paper-v2` icon URLs to refresh browser caches. Preserve the lockup aspect ratio and the existing Inter ExtraBold wordmark outlines; the font license is in `Inter-OFL.txt`.

Customer-uploaded agency/client logos remain separate from the NextReport identity.
