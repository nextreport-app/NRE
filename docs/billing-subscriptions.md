# Launch pricing and Razorpay rollout

## Prices and internal IDs

All amounts below are checkout totals. Match invoicing/tax configuration to these totals; the application does not add a separate 18% GST surcharge. Annual billing charges ten months, giving two months free compared with twelve monthly payments. The trial remains 7 days, 3 clients and 10 reports.

| Display name | Internal ID | Active clients | INR/month | INR/year | USD/month | USD/year |
|---|---|---:|---:|---:|---:|---:|
| Freelancer | `starter` | 10 | ₹399 | ₹3,990 | $5 | $50 |
| Agency | `professional` | 50 | ₹999 | ₹9,990 | $12 | $120 |
| Agency Plus | `agency_plus` | 100 | ₹1,699 | ₹16,990 | $20 | $200 |

Internal IDs for the original tiers stay unchanged. User.planId is a text field, so no database migration is required. Client limits are enforced on the server, including duplicate-client creation. Agency Plus has the same paid reporting safeguards as the other tiers and the Agency tier's retention options (up to 90 days).

The $20 cap refers to monthly USD pricing. INR is regional pricing, not a live exchange-rate conversion. Pricing and new checkouts use INR for India and USD for every other or unknown location. The current request country takes precedence over old browser preferences. If the country changes during checkout, reload Pricing. Recorded payments retain their original currency. Report currencies remain independent of subscription currencies.

## 1. Create twelve new Razorpay plans

In Razorpay Dashboard → Subscriptions → Plans, create **new** plans using the amounts below. Do not reuse old plan IDs that still contain previous amounts, edit existing subscriptions, or cancel active subscriptions as part of this rollout. A mismatched provider plan will be rejected before subscription checkout.

Use period **Monthly, interval 1** for MONTHLY rows and **Yearly, interval 1** for ANNUAL rows. Annual is one full-year charge, not a monthly instalment. The dashboard normally asks for major-unit amounts (₹399 / $5); the API uses the minor units shown separately.

| Hostinger environment variable | Currency | Dashboard amount | API minor units |
|---|---|---:|---:|
| `RAZORPAY_PLAN_STARTER_INR_MONTHLY` | INR | 399 | 39900 |
| `RAZORPAY_PLAN_STARTER_INR_ANNUAL` | INR | 3990 | 399000 |
| `RAZORPAY_PLAN_STARTER_USD_MONTHLY` | USD | 5 | 500 |
| `RAZORPAY_PLAN_STARTER_USD_ANNUAL` | USD | 50 | 5000 |
| `RAZORPAY_PLAN_PROFESSIONAL_INR_MONTHLY` | INR | 999 | 99900 |
| `RAZORPAY_PLAN_PROFESSIONAL_INR_ANNUAL` | INR | 9990 | 999000 |
| `RAZORPAY_PLAN_PROFESSIONAL_USD_MONTHLY` | USD | 12 | 1200 |
| `RAZORPAY_PLAN_PROFESSIONAL_USD_ANNUAL` | USD | 120 | 12000 |
| `RAZORPAY_PLAN_AGENCY_PLUS_INR_MONTHLY` | INR | 1699 | 169900 |
| `RAZORPAY_PLAN_AGENCY_PLUS_INR_ANNUAL` | INR | 16990 | 1699000 |
| `RAZORPAY_PLAN_AGENCY_PLUS_USD_MONTHLY` | USD | 20 | 2000 |
| `RAZORPAY_PLAN_AGENCY_PLUS_USD_ANNUAL` | USD | 200 | 20000 |

Confirm USD recurring subscriptions and international payments are enabled for your Razorpay account. Code cannot enable account-specific payment capabilities. If Razorpay does not support USD subscriptions for your account, ask Razorpay to enable them; do not put an INR plan ID into a USD setting. The existing one-time Orders checkout can be used for an unconfigured option if the account supports that currency, and explicitly does not auto-renew.

## 2. Coordinate Hostinger configuration with the approved release

1. In an isolated test environment, use only Razorpay Test Mode keys, plans and webhook settings. Exercise all twelve combinations, including cancellation and webhook replay.
2. For production, confirm the twelve **Live Mode** plans match the table. The authorized operator manages their IDs in Hostinger's private production environment. Keep ID values private, trim whitespace and retain the previous mapping for rollback.
3. Verify that `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID` and `RAZORPAY_WEBHOOK_SECRET` belong to the intended environment. Never mix test and live credentials.
4. Coordinate the mapping with the [Hostinger release procedure](HOW_TO_SHIP_A_CHANGE.md). Editing an environment file does not change an already running process. Align build-time public settings and runtime configuration. A mismatched plan will fail validation.
5. After an approved release, check the active revision and verify displayed options in both regions. Reconcile a legitimate existing payment to confirm live settlement. A new charge requires explicit owner authorization.

Pricing changes alone do not require a database migration, cache purge or cancellation of existing paid subscriptions.

## 3. Webhooks and verification

Keep the production webhook URL `https://nextreport.net/api/payments/webhook` and secret private. For Test Mode, use an isolated test origin with the same route path and a distinct signing secret. Verify the following events on the matching environment.

- `payment.captured`
- `refund.processed` (after migration and application rollout)
- `subscription.authenticated`
- `subscription.activated`
- `subscription.charged`
- `subscription.cancelled`
- `subscription.completed`
- `subscription.halted`

Stop auto-renewal requests immediate cancellation at Razorpay. NextReport clears only the matching renewal link after confirmation and keeps the plan and paid-through date. If confirmation fails, check the provider before assuming renewal has stopped. Review earlier cycle-end requests separately, including subscriptions already unlinked locally.

Check successful signature verification, exactly one payment application on callback/webhook replay, paid-through date, correct plan name, and client limit (10/50/100). Test cancellation stops renewal while preserving already paid access. The application fetches authoritative provider state and rejects an amount, currency or billing-period mismatch.

### Mandate authorization and paid invoices

Razorpay can return a zero-value mandate authorization while the actual charge has a separate payment ID. Keep callback verification strict. If a recurring callback cannot confirm payment, the browser can request a refresh at `POST /api/payments/reconcile-subscription` using the checkout ID returned by the server before opening Checkout. This route requires a signed-in owner and resolves the latest subscription checkout, its active provider subscription and a paid invoice for the current billing period. It obtains the payment ID directly from Razorpay. The normal ownership, capture, currency, amount, plan, refund and replay checks apply to that payment.

An HTTP 202 response means the purchase is still unconfirmed. Checkout checks again after two and five seconds. If it remains unconfirmed, check Billing and provider delivery records before another purchase. The webhook remains essential for asynchronous confirmation and future renewals. When troubleshooting, use the paid invoice and its captured payment for reconciliation. Never count a mandate authorization as a purchase.

### Processed refunds

Apply the additive migration `20261224233000_billing_refunds` to the target database before using the updated application. Deploying the application alone is insufficient. During rollback keep the ledger and reconcile any events received by the old application.

The webhook verifies the signature on every delivery. A previously recorded refund for the same payment is acknowledged immediately. For a new refund it retrieves the refund, payment and checkout association from Razorpay. Provider throttling returns HTTP 503 with Retry-After so an unprocessed event can be retried. Each processed refund ID can be recorded once. A refund may arrive before payment confirmation. A fully refunded payment cannot open new paid access. Partial refunds keep the original purchase amount and show the remaining balance in Admin → Subscriptions → Payment history. **Recent processed refunds** includes the latest 25 records, including early events. These amounts exclude provider fees and represent the recorded events only.

A refund and a renewal cancellation have separate effects. Partial refunds leave access unchanged. Once processed refunds total the full payment, remove the time granted by that payment. Retain the latest unexpired, still-funded period for the same account and plan. Preserve a replacement plan, subsequent purchase, or independent expiry. Keep payment history intact. A refund alone does not stop future billing. Review full refunds already recorded before rollout separately because duplicate delivery does not reapply the policy. If the customer also requests cancellation, follow the cancellation flow separately and confirm provider status.

For acceptance, use one test order and one test subscription. Compare payment IDs, amounts, currency and invoice against the provider ledger. Process a partial refund and replay its signed event, then refund the remaining balance. Verify one entry per refund, zero remaining balance, unchanged prior paid-through dates and no duplicate purchase email. Confirm a failed or pending refund changes no amounts. Check the provider's webhook delivery history for non-2xx results. Investigate any unmatched payments and retry after checkout metadata becomes available. Reconcile historical refunds and any missed events against the provider export, requesting delivery replay where supported. This migration does not backfill earlier events.

## 4. Existing subscriptions and pending checkouts

New plan IDs affect **new subscriptions**, not subscriptions already attached to old provider plans. Original stored checkout amounts (including old annual totals ₹7,670.40 / ₹12,470.40 / $86.40 / $144) remain recognized for those records. Renewals can validate their original provider plan even after environment IDs change. Existing subscription prices are not silently changed.

The UI display names become Freelancer (old Agency) and Agency (old Professional), preserving their 10/50-client limits. Existing paid users still need support for a paid-plan change to avoid overlapping subscriptions; new customers can buy all three tiers directly.

An unpaid old checkout may still be open at the provider. If the application reports an already-open checkout after a price change, review/cancel that unpaid checkout with the owner before starting another; do not delete billing records to bypass the guard. The compatibility path accepts only exact known historical amounts on server-recorded checkouts, never arbitrary client-supplied prices.

For rollback, restore the prior application deployment **and** prior environment plan-ID mapping together. Preserve old provider plans for existing subscribers and rollback.

## Historical local verification of the pricing rollout

- 95 pricing, signature/provider-plan, checkout-route, entitlement and retention unit/integration tests passed (provider requests mocked).
- 14 local PostgreSQL guard tests passed, including concurrent creation into the 100th slot and old-price renewal after provider plan IDs change.
- 52 SEO/currency/timezone/analytics readiness tests passed.
- Production build and scoped lint passed. Browser checks covered homepage/pricing at 320/390/768/1440px, light/dark, INR/USD, monthly/annual; no document overflow or page errors.
- Razorpay Test/Live Mode account configuration, actual payment delivery and production deployment remain owner actions.

## Owner payment notifications and history

The verified owner can open **Admin → Subscriptions & payments** (`/admin/subscriptions`).
The screen lists confirmed purchases and renewals with customer name/email, purchased
plan, amount/currency, monthly or annual billing, recorded time (IST), paid-through
date and owner-email delivery state. Active paid-access counts exclude admin overrides.
Use **Refresh payments** for the latest records. Amounts are historical checkout totals,
not monthly recurring revenue; annual charges are shown as annual. Older payments
without the new alert intent show “Not tracked (earlier payment)”. This page reads the
existing ledger and requires no migration or backfill.

New confirmed payment notifications go directly to `nextreport.net@gmail.com` by default.
Optionally override `SUBSCRIPTION_NOTIFY_EMAILS` with comma-separated recipients. This
is separate from legacy `BILLING_NOTIFY_EMAILS`. Existing `RESEND_API_KEY`, verified
sending domain and Razorpay webhook configuration must work in the deployed environment.
No real email or charge is sent by local tests.

Both verified checkout callbacks and signed captured-payment webhooks queue the same
`admin-payment:<payment ID>` email intent. Callback/webhook replay reuses the key;
a webhook queue-write failure returns an error so the signed webhook can retry without
applying payment twice. Owner-alert failures never change successful browser checkout verification into an error. Once queued, provider failures use the existing email-delivery
retry queue (including the daily trial-lifecycle recovery job). Activation/authorization
alone never sends a payment alert. A verified older capture from the same active
subscription is recorded with its own period end if received after a newer renewal.
It does not change current access or send another plan-change confirmation. Provider acceptance is shown separately from inbox
delivery; “Sent to email provider” does not prove Gmail delivery. The email links to the
private payment-history page. No historical alert batch is sent on deployment.

### Customer subscription and trial directory

The same owner-only page includes a paginated, searchable **Customer accounts**
list. Filter by active paid access, active trials, trials ending in the next 72
hours, expired/cancelled access or current plan. Plan headings above the list
link to the corresponding paid-access accounts. Owner and configured staff
identities are excluded case-insensitively.

Rows show name/email, verification, plan/access status, account creation (trial
start for standard signups), trial end, subscription date, paid-through date,
recurring subscription linkage, recorded payment count, last login and client/
report activity. Access can exist without a captured payment in this ledger;
such rows explicitly say **No confirmed payment recorded**, rather than treating
an assigned or historical plan as proof of a purchase. Trial dates remain visible
for paid accounts as historical context. Refresh overview updates both directory
and payment history. No entitlements, trial dates or email notifications change.
