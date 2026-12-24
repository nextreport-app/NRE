import { prisma } from "./prisma";
import { OWNER_ADMIN_EMAILS } from "./admin-accounts";
import { queueEmail, deliverQueuedEmail } from "./email-delivery";
import { getPlanDisplayName } from "./plan-labels";
import { appBaseUrl } from "./app-base-url";
import type { PaymentReview } from "./billing-entitlements";

export const adminPaymentAlertKey = (paymentId: string) =>
  `admin-payment:${paymentId}`;
export function subscriptionAlertRecipients(): string[] {
  const raw = process.env.SUBSCRIPTION_NOTIFY_EMAILS?.trim();
  return [
    ...new Set(
      (raw ? raw.split(",") : OWNER_ADMIN_EMAILS)
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}
export function billingAmount(amount: number, currency: string) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(
    amount / 100,
  );
}
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
export function adminPaymentEmail(input: {
  email: string;
  name: string | null;
  planId: string;
  amount: number;
  currency: string;
  interval: string;
  paymentId: string;
  paidThrough: Date;
}) {
  const plan = getPlanDisplayName(input.planId);
  const subject = `Payment received — ${plan} — ${input.email}`;
  const lines = [
    `Customer: ${input.name || "—"}`,
    `Email: ${input.email}`,
    `Plan: ${plan}`,
    `Payment: ${billingAmount(input.amount, input.currency)} (${input.interval === "annual" ? "annual" : "monthly"})`,
    `Paid through: ${input.paidThrough.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST`,
    `Payment ID: ${input.paymentId}`,
    "This is a confirmed payment. It may be a first purchase or a renewal.",
  ];
  const url = `${appBaseUrl()}/admin/subscriptions`;
  return {
    subject,
    text: [...lines, "", `View subscription payments: ${url}`].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;color:#142d4e;max-width:600px"><h1 style="font-size:22px">Payment received</h1>${lines.map((line) => `<p>${escape(line)}</p>`).join("")}<p><a href="${escape(url)}">View subscription payments →</a></p></div>`,
  };
}
/** Separate from purchase receipts. The durable owner queue also retries these alerts. */
export async function sendAdminPaymentReview(review: PaymentReview) {
  const overlap = review.status === "overlap";
  const key = overlap ? `admin-payment-overlap:${review.paymentId}` : `admin-payment-review:${review.paymentId}`;
  const subject = overlap
    ? "Review a captured payment overlapping current access"
    : "Review a captured payment on an inactive subscription";
  const lines = [
    `Payment ID: ${review.paymentId}`,
    `${overlap ? "Checkout" : "Subscription"} ID: ${review.checkoutId}`,
    overlap ? "Existing paid access was preserved. Check both checkouts for overlapping charges and renewals."
      : `Provider status at verification: ${review.status}`,
    "This capture had no matching payment record. No access was granted by this check.",
    "Check the latest ledger and provider invoice, settlement and refund status before taking action.",
  ];
  const to = subscriptionAlertRecipients();
  if (!to.length) throw Error("No payment review recipient configured.");
  await queueEmail({
    key, kind: "ADMIN_PAYMENT", userId: review.userId,
    payload: {
      to, subject, text: lines.join("\n"),
      html: `<h1>${subject}</h1>${lines.map(line => `<p>${escape(line)}</p>`).join("")}`,
    },
  });
  return deliverQueuedEmail(key);
}

/** Only recorded, verified payments create receipts. Stable keys recover safely on webhook/browser replay. */
export async function sendAdminPaymentAlert(paymentId: string) {
  const payment = await prisma.billingPayment.findUnique({
    where: { id: paymentId },
  });
  if (!payment) return;
  const [checkout, user] = await Promise.all([
    prisma.billingCheckout.findUnique({ where: { id: payment.checkoutId } }),
    prisma.user.findUnique({
      where: { id: payment.userId },
      select: { email: true, name: true },
    }),
  ]);
  if (!checkout || checkout.userId !== payment.userId)
    throw Error("Payment notification checkout is unavailable.");
  const key = adminPaymentAlertKey(payment.id);
  await queueEmail({
    key,
    kind: "ADMIN_PAYMENT",
    userId: payment.userId,
    payload: {
      to: subscriptionAlertRecipients(),
      ...adminPaymentEmail({
        ...checkout,
        email: user?.email ?? "Account removed",
        name: user?.name ?? null,
        paymentId: payment.id,
        paidThrough: payment.paidThrough,
      }),
    },
  });
  return deliverQueuedEmail(key);
}
