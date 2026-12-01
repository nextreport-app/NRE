# Shared navy brand hierarchy

Baseline: `718ca367`. The light website and workspace now share `--nre-brand-navy: #0b285a` for headings, navigation and the wordmark, and `--nre-brand-body: #16191e` for neutral copy. The announcement strip is navy with white text. Hero eyebrow text is navy; hero copy is medium-weight near-black; trust labels are semibold.

The wordmark remains the same outlined artwork, including its blue x. Shared footer colors, CTA fills, semantic status colors, report branding and all content remain intact. Dark appearance retains readable pale headings/copy; fixed dark product examples, wizard previews and client reports are excluded from the light-page overrides.

The shared root body class is also included in safe route fixtures so their colors match the real layout. Browser checks inspect computed heading, navigation, announcement, logo, trust-label and body colors. `check-marketing-appearance.cjs` covers homepage invariants and public URL/theme consistency, while `check-marketing-detail.cjs` checks all five detailed marketing routes and their heading palette. No form submission, account mutation, report generation or payment is needed for this review.

Verified: production build including TypeScript, targeted ESLint and 79 regression tests passed. The safe fixture sweep passed 390 route/theme/width checks (39 pages × 2 appearances × 5 widths) with no overflow and asserted navy headings and account navigation. Built-app checks passed 40 public URL/theme cases and 50 detailed-page viewport cases. Computed contrast review found no remaining failures. Desktop/mobile screenshots were reviewed. Long permission URLs on Privacy now wrap at 320px. External video posters remain provider-dependent; video IDs and behavior are unchanged.


## Approved headline accents

After baseline `321e05c1`, “for clients in minutes.” in the hero and “your first deck” in the bottom CTA return to the previous brighter blue (`#1769d2`) in light appearance. “Automate reporting” and the surrounding CTA heading remain navy. These explicit exceptions override the shared heading palette without altering copy, typography, navigation, body text or the wordmark. The browser appearance check asserts both accent colors.

Accent restoration verification: production build including TypeScript, targeted ESLint and the 40 built-app URL/theme checks passed. Both accent colors and the unchanged headline/subtext/metrics are asserted; desktop/mobile rendering was checked at 390/768/1024/1440px in both appearances.
