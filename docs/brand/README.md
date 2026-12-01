# NextReport — option B identity

The wordmark stands on its own, with blue on the x and a near-black body. The standalone blue N is for favicons and compact app identity; do not add it beside the wordmark in navigation.

- Primary blue: `#1769d2`; light-surface wordmark: `#101114`.
- `public/brand/nextreport-wordmark.svg` and `.png`: primary wordmark, transparent background.
- `nextreport-wordmark-inverse.svg` / `.png`: white lettering for dark surfaces, with the same blue accent.
- `nextreport-icon.svg`: scalable blue rounded-square N.
- `nextreport-icon-{16,32,180,512}.png`: favicon, touch icon and high-resolution app/organization icon.
- `src/components/brand-wordmark.tsx`: accessible inline vector; `inverse` is available for permanently dark report headers. Normal lettering inherits the interface's theme color.
- Emails use PNG wordmarks with alternate text for clients that block remote images. Existing customer-branding and hidden-branding rules still apply.

Preserve the wordmark's aspect ratio. The outlined artwork is shared between the React component and exported assets through `src/lib/brand-artwork.json`, so rendering does not depend on installed fonts. It uses Inter ExtraBold outlines (weight 800, optical size 32), with custom spacing and a blue x treatment. The source font's SIL Open Font License is included in `Inter-OFL.txt`.

Run `node scripts/regenerate-brand-icons.mjs` to regenerate all exports. This also replaces the legacy square logo/favicon paths and synchronizes `public/favicon.ico` with Next.js's `src/app/favicon.ico`. The ICO stores 16, 32 and 48px images. Metadata points to the new brand icon paths so existing bookmark/browser caches have a fresh URL.

Verification includes asset dimensions/alpha, ICO frame decoding, accessible wordmarks, email output and customer-branding rules. Browser review covers both interface themes, navigation/authentication, 16/32px icon rendering and responsive layouts. No existing emails are resent by this change.

Validation for this implementation: production compile and TypeScript passed; targeted ESLint passed; 65 tests passed. A fixture sweep covered 39 pages in both themes at four widths (312 checks) without horizontal overflow. Built-app browser review covered 72 route/theme/width combinations without client exceptions, verified the new favicon URLs, and inspected light/dark email previews. Private workspace/report states used fixture accounts; no messages were sent and no production account data was changed.
