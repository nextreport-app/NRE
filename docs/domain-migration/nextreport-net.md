# NextReport .net transition

Status: preparation only. Current canonical production origin and sender remain .in. Do not deploy a global replacement before DNS, TLS, provider callbacks and verified sending are ready.

## Approved outcome

- Canonical web origin https://nextreport.net; www redirects to apex.
- Existing .in and www.in browser links preserve path and query when redirecting to .net.
- Public contact hello@nextreport.net forwards to nextreport.net@gmail.com.
- Also preserve support@ and billing@ aliases and route them into the new inbox. Inventory additional existing aliases before changes.
- All website form channels, billing/payment alerts, template conversion notifications, report alerts and signup notices use the new routing.
- Existing owner account changes to nextreport.net@gmail.com while keeping the same User ID and relationships. No second owner account, no recreated clients or subscriptions.
- Retain .in domain and mail routing for continuity. Changing aliases does not migrate historical Gmail messages, Drive ownership, or third-party account identities.

## Ordered gates

1. Add .net to the existing Cloudflare account. Copy only the two nameservers Cloudflare assigns into Hostinger's .net registrar nameserver settings. Keep .in untouched. Wait for Active.
2. Add .net apex A record to the existing VPS (82.25.105.109), www CNAME to apex; match deliberate proxy/TLS settings after the new origin certificate is installed. Do not publish an AAAA record without verified IPv6 service. Keep certificate validation and Cloudflare reachability intact. No blind proxy switch.
3. Configure .net Cloudflare Email Routing: verify nextreport.net@gmail.com as destination, then hello/support/billing aliases. Inspect generated MX, SPF and routing records. Do not duplicate SPF records at one hostname.
4. Add .net to the existing Resend account and verify the exact sending/DKIM records Resend supplies. Keep inbound MX delegated to Cloudflare; do not overwrite it with unrelated provider MX. Verify relevant envelope subdomain records separately. Add staged DMARC policy after SPF/DKIM alignment review. Verify Gmail receipt and replies without loops. Forwarding alone does not enable Gmail to send as hello@nextreport.net; authenticated send-as needs separate setup if desired.
5. Install certificate coverage for .net + www.net on the origin; retain .in certificate for HTTPS redirects and legacy callbacks. Build reversible Nginx configuration with nginx -t before reload; preserve trusted proxy handling, private localhost app binding, upload limits and timeouts.
6. Register new provider URLs while retaining old URLs where supported. Keep the same OAuth applications, client IDs/secrets, encryption keys and database. Update verification/domain branding and re-review requirements with each provider.
7. Prepare code/env/operations changes from source-inventory.json, tests and rollback instructions. Include runtime NEXTAUTH_URL/AUTH_URL/NEXT_PUBLIC_APP_URL, scheduler Host handling, deployment health helper, GitHub quality-agent origin, canonical/sitemap/robots/OG/schema, translations/legal/contact copy, report footers/PPTX, share links, all notification channels and verified FROM sender.
8. Before cutover inspect unresolved queued emails and scheduled runs; preserve their frozen payloads and links. Do not rewrite previously accepted email evidence or preserved report content. Existing .in links remain reachable.
9. Back up database and environment/Nginx configuration. Safely pause only affected background work if required. Change canonical origin and sender only after verification gates; activate tested release, restart app, check internal/public readiness, then resume timers.
10. Move owner identity using exact User ID and guarded transaction after verifying new mailbox ownership. Inventory existing Google auth Account linkage, credentials and email-verification state first. Keep identity-provider subjects distinct; new Gmail is a different Google identity and must be linked deliberately, never by blanket replacement or creating a new app owner. Preserve old provider grants/Drive identities unless an explicit account migration is requested. Test old-session/new-domain login and admin access; expect a fresh login because browser cookies do not move across domains.
11. Enable old-domain browser redirects after checking callback/webhook exceptions. POST webhooks must remain processable at their registered URL until providers are updated; do not assume providers follow redirects. Test provider callbacks started before cutover and manage in-flight login states safely.
12. Verify every form category, new sender authentication and Gmail arrival; login/password reset/verification, OAuth connections, wizard CSV/API, PPTX/browser/Drive, reporting desk/archives, billing checkout/webhook, schedulers, admin/quality agents, robots/sitemap/canonical and old path/query redirects. No customer emails or charges merely to test migration.
13. Update Search Console, analytics/tag settings, Meta verification/apps/review materials, Razorpay business website/webhook URLs, social bios, external legal links, recovery documents and backup/deploy origin settings. Preserve old email aliases and domain renewal reminders.

## Provider endpoint inventory

Add these new URLs to the corresponding existing app configuration before changing runtime origin:

- Google sign-in: https://nextreport.net/api/auth/callback/google (confirm active auth provider configuration).
- Google Drive: https://nextreport.net/api/google-drive/callback
- Google Ads: https://nextreport.net/api/google-ads/callback
- GA4: https://nextreport.net/api/ga4/callback
- Search Console: https://nextreport.net/api/gsc/callback
- Meta Ads: https://nextreport.net/api/meta/callback
- Meta Social: https://nextreport.net/api/social/meta/callback
- Meta deletion: https://nextreport.net/api/meta/data-deletion
- Meta Social deletion: https://nextreport.net/api/social/meta/data-deletion
- TikTok: https://nextreport.net/api/tiktok/callback
- Razorpay: https://nextreport.net/api/payments/webhook

Inventory any additional external callbacks in provider dashboards; source routes alone cannot prove dashboard registrations.

## Notification configuration inventory

Review CONTACT_NOTIFY_EMAILS, DEMO_NOTIFY_EMAILS, NEWSLETTER_NOTIFY_EMAILS, SUPPORT_NOTIFY_EMAILS, BILLING_NOTIFY_EMAILS, REPORTS_NOTIFY_EMAILS, SIGNUP_NOTIFY_EMAILS, SUBSCRIPTION_NOTIFY_EMAILS, TEMPLATE_NOTIFY_EMAILS, ADMIN_EMAILS, SOCIAL_PROOF_USER_EMAIL and any configured custom sender/reply-to settings. Preserve other staff/customer addresses. Public address remains hello@nextreport.net; internal notifications may go directly to the verified new Gmail to avoid forwarding dependency.

## Rollback

Retain the prior built release and backed-up environment/Nginx config; retain both DNS zones, both sender verifications and callback registrations. Before reverting origin, inspect emails and OAuth states created after cutover. Preserve all data and accepted-send evidence. Test health after any rollback. Do not disable .in, delete old Google Accounts, rotate protection keys, or bulk-edit customer emails.

## Preparation progress

Confirmed by the operator:
- .net registered at Hostinger; Cloudflare zone active on anna/leonidas.
- Proxied apex A and www CNAME configured.
- Cloudflare forwarding aliases created; hello@.net forwarding to the new Gmail tested.
- New Gmail destination verified; .net Resend domain verified with sending enabled, receiving disabled.
- Existing Resend key permits the new domain. No rotation required.
- .net origin certificate installed by the pinned preparation helper; both hosts show the staging message through Cloudflare Full (strict).
- New Google sign-in/Drive/Ads/GA4/GSC callback registrations saved, retaining old entries.
- New Meta Ads/Social callback registrations saved.
- TikTok not connected or used; retain a deferred callback/branding checklist if enabled later.
- Razorpay temporarily edited to .net and then restored to .in while the new domain serves 503. Do not switch it again until the new handler is live.

The feature branch contains application substitutions and the read-only Hostinger release preparation helper. No domain cutover has happened. Next prepare the release, then review actual owner/in-flight-job state before activating.

Preparation checks: .net production build passed; relevant origin/email/provider tests passed; deployment Python and Node tests passed. Broad app regression run passed 1,764 tests with one unrelated existing failure: agency-logo-spec.test.ts expects display dimensions in guidance that are absent from the unchanged main implementation. Database opt-in suites were not enabled in that run. No production data or email was touched by local tests.

Cutover must install the new cron runner and readiness helper into the stable /opt/nextreport/ops paths as well as activating the application release. Preserve existing secret values. GitHub quality/recovery workflows must use NEXTREPORT_APP_ORIGIN=https://nextreport.net if an explicit repository variable is configured; existing read/worker secrets remain unchanged.

## Activation helper and recovery boundary

`hostinger-activate-net.py` activates only the prepared 6c84273b release from the reviewed 24fb8f4a baseline. It validates the private preparation hashes and preserved configuration values, snapshots changed files with restricted permissions, pauses active timers, refuses in-flight generation/delivery and frozen mail to old inboxes, and reloads the new Nginx configuration only after syntax checks. The old Razorpay endpoint and signed deletion/quality paths keep direct proxy routes; browser URLs redirect with their path and query. Public readiness includes negative signature checks against both old and new payment endpoints; no paid event is submitted.

The owner transaction uses the existing User ID, locks its row, rejects a registered destination email, compares untouched fields, and changes only email/verification/authVersion/updatedAt. It preserves Google provider identifiers and grants, client/report ownership, password hash and paid access. Old sessions and password/verification tokens are revoked. Automatic rollback handles an uncertain commit acknowledgement by inspecting the stored identity, not assuming failure means nothing committed. If an independent account change prevents safe owner rollback, configuration is left on the working .net release and timers stay paused for operator attention rather than overwriting the intervening change.

Root-only recovery snapshots and the journal live under `/opt/nextreport/control/net-cutover-<UTC timestamp>`. A hard process/server interruption requires inspection of this journal and the actual User row before restoring files; do not blindly run the old generic release rollback after a domain/identity migration. A successful normal activation refreshes the deployment-state record and can then be followed by the ordinary main deployment. Payment keys, webhook secret, protection keys and provider client IDs do not rotate.

The stable backup helper is upgraded only from its reviewed checksum, adding .net Nginx and certificate files to the encrypted bundle. Run the backup service after activation to create and restore-verify a current .net snapshot. Existing .in mail routing is retained until all fresh form/sender/account tests and external notification-address changes are complete, as a temporary safety measure; the operator has requested its eventual removal.

Follow-up main promotion also opens the existing signed Social Meta deletion endpoint through the public proxy boundary; its route-level signature check still rejects unsigned requests. Verify it publicly before changing the Meta app's single-value deletion URL. The already prepared 6c84273b activation itself does not contain that follow-up proxy fix.

Post-activation external work remains: existing Razorpay webhook URL (same secret/events), provider website/privacy/deletion and Google authorized-domain/branding settings, GitHub NEXTREPORT_APP_ORIGIN if explicitly configured, Search Console/analytics settings, and vendor administrative/notification emails (Hostinger, Cloudflare, Resend, Google Cloud, Meta, Razorpay, GitHub and any monitoring providers). Transfer project/admin access deliberately before removing old Gmail access. Old Gmail history and Drive file ownership are not moved by changing the NextReport login email; existing connected grant identities remain factual and intact.

## Confirmed production cutover

Operator ran the reviewed activation helper successfully on 2026-12-19 (recovery snapshots: net-cutover-20261219T204204Z). Public readiness, redirects, both payment endpoints and owner transaction passed. The post-cutover encrypted backup/restore service returned Result=success and ExecMainStatus=0. Operator then confirmed successful sign-in with the new primary email and the existing client/four reports, and changed the existing Razorpay Live webhook URL to .net while preserving its secret/events.

The first follow-up GitHub deployment stopped in its tooling-test step before touching the VPS because the opt-in database test required pg at module scope despite being skipped. The test now loads pg only when a deliberately isolated test URL is supplied. The dependency-free deployment-tooling rehearsal passes without installing application packages. No domain or database rollback was needed; the already activated .net release remained live throughout.

## External and mail verification progress

Operator confirmed Google OAuth branding/domain updates (including removal of the retired Vercel authorization after client cleanup), Meta website/privacy/deletion settings, Search Console domain verification/sitemap/Change of Address, and GA4 web-stream URL update. Contact and Support optional-phone validation and all form feedback contrast were corrected in 4c7258b3; deployment/CI passed, and the operator then confirmed receipt of all test form notifications and acknowledgements in the new Gmail.

Operator reports remaining vendor account/notification addresses updated, except Cloudflare: changing the Cloudflare account email returns an error and is deferred. Keep the old Gmail accessible for that service and existing Google-owned assets. Razorpay's remaining merchant-review requirements are also deferred. Do not label either external item resolved without confirmation.

`hostinger-net-final-audit.cjs` is a root-operated read-only closure check. It reports canonical/notification settings, preserved protected values, owner ID and relationship counts, public pages and path/query redirects, unsigned callback rejection, read-only quality-token authentication, operations helpers, timers and recent verified backups. It does not run a cron job, send mail, process an authentic provider event, change DNS, delete mail routing or alter a user record. Attention results require review; passing the script does not prove the external Cloudflare email change or Razorpay merchant review is complete.

## Owner-confirmed external closure (December 20, 2026)

The owner confirmed Cloudflare and Razorpay account login emails were updated
to the new Gmail, Razorpay was completed, Google Business Profile and public
links were updated, and hello@nextreport.net is the outgoing contact identity.
The earlier deferred Cloudflare/Razorpay notes above record historical progress.
The root read-only audit returned 40/40 passes, including original owner ID and
client/report preservation, callbacks, canonical settings, timers and verified
backups. Old .in incoming email routing was intentionally removed; web redirects
and signed legacy machine callbacks remain. Existing Google-owned assets still
require retaining access to the original Google account.

The follow-up repository audit corrects latent .in redirect configuration,
legacy hosting copy and header precedence, backup source/pin drift and current
operator documentation. Historical evidence and rollback scripts intentionally
retain old domains. Application hosting is on Hostinger; private Vercel Blob
is still a storage dependency.
