# Shared website and workspace appearance

Light is the fresh-browser default. Account → Appearance and the footer control share one browser preference (`nre.theme.v3`). System follows the OS only when selected. Existing workspace preference wins over the old public-site preference during migration; the new shared choice wins thereafter. No account database field or migration is required.

All physical page routes are discovered by the boot-script regression test. Before-paint initialization, client navigation, reloads, cross-tab updates and system changes use the same preference. Public pages, authentication and workspace layouts retain their navigation structure while sharing palette tokens. Report-template choices and intentionally dark report previews remain independent. Browser theme-color, 404 and root-error fallback follow the same appearance.

## Validation

- Production compile and TypeScript checks, targeted ESLint, and theme/account/admin/share/SEO regression tests.
- Headless Chromium: actual provider, footer and Account control; 21 combinations of route and theme changes; fresh light on a dark OS, OS changes, cross-tab storage synchronization and reload persistence.
- Safe rendered page fixtures: 39 pages × light/dark × 1440/390px = 156 layout checks; no horizontal overflow or text contrast below 4.5 flagged by the automated audit. Dynamic states, images and embedded content are not comprehensively covered by static fixtures.
- Built local app: 20 public/auth/help/404 URLs in both themes, 40 checks without client-side exceptions. Home, Pricing and CSV guide screenshots reviewed with real logo assets.
- Private workspace/admin pages use mocked account data. No production login, database mutation, email, payment or OAuth action was performed.

Reproduce fixtures with `NRE_VISUAL_AUDIT_DIR=/tmp/unified-pages npx vitest run src/components/__tests__/workspace-visual-audit.test.tsx`. Run the build with `npx next build --webpack`; the package's build script also runs database migrations and is unnecessary for this appearance change.
