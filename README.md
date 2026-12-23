# NextReport

Automated ad performance reporting for Meta Ads. Upload a CSV, get a fully
branded PowerPoint report with AI-written insights in minutes.

Internal engine: **NextReport Engine (NRE v1)** — a TypeScript port of the
tested `meta_ads_report_v4.js` Apps Script (see `reference/`), covering
column auto-detection, data-first objective detection, MTD-Daily-CSV
aggregation, account health scoring, and native PPTX generation from the
`ADS_TEMPLATE_V2` template.

Upload accepts `.csv`, `.tsv`, `.txt`, `.xlsx`, `.xls`, and `.ods` — file type
is detected from content (magic bytes), not the extension. Delimiter (comma/
tab/semicolon), text encoding (UTF-8/UTF-16), and BOMs are all auto-detected;
for Excel workbooks, a sheet named "MTD Daily CSV" (or "Previous Month Data"
for that upload slot) is used if present, otherwise the first sheet with
data. See `src/lib/nre/parse-file.ts`.

After a report is generated, users can **Download PPTX** (as before) or
**Get Google Slides Link**, which uploads the generated file to the user's own
Google Drive with `mimeType: application/vnd.google-apps.presentation` (Drive
converts it to an editable Slides file automatically), sets sharing to
"Anyone with the link can view", and returns that link — opened in a new tab
and shown inline to copy. This needs the `drive.file` OAuth scope (the app
can only see/manage files it creates, nothing else in the user's Drive), so
"Continue with Google" always requests it and always shows the full consent
screen (`prompt=consent`) — that's deliberate: it's the only way to
reliably get a refresh token back on every sign-in, which the Slides feature
needs to call the Drive API outside the login request itself. A user who
only ever signed up with email/password sees a "Connect Google Drive" prompt
in place of the link the first time they try it. See `src/lib/google-drive.ts`
and `src/app/api/reports/[id]/slides/route.ts`.

The report upload wizard is a 5-step flow: **Upload → Campaigns → Dates →
Preview → Generate**. After the CSV validates, step 2 lists every campaign
found and lets the user exclude any before it reaches the NRE engine at all
(`src/lib/nre/campaigns.ts`); step 3 picks the weekly window that drives the
campaign/ad-set/chart slides — "last 7 days ending yesterday" (default),
"previous 7 days", or a custom range validated against the CSV's own date
bounds, with a soft confirmation if it's over 7 days. MTD is never affected
by that choice — it's always the full reporting month through yesterday,
computed and shown automatically (`src/lib/nre/date-range.ts`,
`resolve-date-selection.ts`). Both choices are saved per client and pre-fill
the next upload. The campaign preference is stored as the *excluded* set
(`Client.lastDeselectedCampaigns`), not the selected one — a campaign the
user explicitly unchecked stays unchecked next time, but a brand new
campaign that didn't exist in any previous upload defaults to selected,
the same as every other campaign the user never excluded.

## Production

The canonical site is **https://nextreport.net**. Both `.in` hosts and
`www.nextreport.net` forward to it with paths and queries preserved. Selected
legacy signed machine callbacks remain directly proxied for compatibility.

The application runs on Hostinger under systemd and Nginx. PostgreSQL and
private Vercel Blob storage remain external dependencies; moving application
hosting did not migrate or delete stored reports. Preserve the Blob store.

Subscriptions, supported currencies, current prices and workspace limits are
defined in `src/lib/plan-pricing.ts` and the subscription modules. Razorpay
handles payments; the signed webhook is `/api/payments/webhook`. See `/pricing`
for the current offer rather than copying historical prices from documents.

## Local development

```bash
npm ci
cp .env.example .env
# Fill local-only database URLs and a development AUTH_SECRET privately.
# Confirm DATABASE_URL and DIRECT_URL target a disposable local database.
npx prisma migrate deploy
npm run dev
npm test
```

Provider integrations, report storage, AI generation and email require their
own configured credentials. Do not use production credentials for automated
local testing. Use mocked providers or isolated test services.

## Deployment and recovery

Push tested changes to `main` to run **Deploy to Hostinger**. Vercel application
deployments and cron execution are retired. The Hostinger deployment guard
refuses unapplied schema changes; prepare additive migrations with the reviewed
operator helper before activating code that requires them.

- [Shipping and validation](docs/HOW_TO_SHIP_A_CHANGE.md)
- [Hostinger deployment and rollback](scripts/deploy/hostinger-autodeploy.md)
- [Encrypted backups and restore verification](scripts/deploy/hostinger-backups.md)
- [Operations and historical migration helpers](scripts/deploy/README.md)

Production settings are root-private in
`/opt/nextreport/control/production.hostinger.env`; never commit or print them.
Canonical URLs use `https://nextreport.net`, the application sender is
`hello@nextreport.net`, and internal notifications use the new owner inbox.
Restart/rebuild using the deployment procedure when runtime/build settings
change. OAuth providers must authorize their corresponding `.net` callbacks.

`npm run build` includes `prisma migrate deploy`. For a code-only build check
that must not apply migrations, run `npx next build --webpack` with isolated test
configuration. Use the service journal and error reference to investigate
production errors; avoid disclosing credentials or customer payloads.

Historical SEO evidence and `reference/` source material retain original URLs
as provenance. They are not current deployment instructions.

Run `npm run lint` to check maintained application code, tests and scripts with
zero warnings allowed. CommonJS utilities keep their native import syntax;
historical `reference/` artifacts and generated browser bundles are outside
application lint. See [lint validation](docs/lint-maintenance-audit.md) and the
[live/mobile acceptance checklist](docs/audit-live-acceptance.md).

## Project structure

```
prisma/schema.prisma       Auth (User/Account/Session) + Client + Report models
src/lib/nre/                NextReport Engine — the ported business logic
src/lib/pptx/                OOXML .pptx generation engine (no external deps)
src/lib/ai/                  Anthropic-primary/Groq/Gemini-fallback insight writing
src/lib/subscription.ts      Trial/plan status + gating rules (lib/subscription-guard.ts enforces them server-side)
src/lib/razorpay.ts           Razorpay client + payment signature verification
src/app/(dashboard)/         Authenticated app (clients, reports, billing)
src/app/api/                 Route handlers
templates/                   .pptx report templates
reference/                   Original Apps Script + spec (source of truth)
```
