import { prisma } from "./prisma";
import { isBillingInterval, isPlanId, isPricingCurrency, getRazorpayPlanId, razorpayClient } from "./razorpay";
import { isSupportedCheckoutAmount } from "./plan-pricing";
import { ServiceError } from "./service-error";

export type PaymentReview = {
  paymentId: string;
  checkoutId: string;
  userId: string;
  status: "cancelled" | "completed" | "halted" | "overlap";
};

/** Calendar billing period, clamped at month-end rather than spilling into the next month. */
export function billingPeriodEnd(start: Date, interval: "monthly" | "annual"): Date {
  const end = new Date(start);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + (interval === "annual" ? 12 : 1));
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, last));
  return end;
}

/** HMAC proves authenticity, not purchaser ownership/tier/amount/capture or entitlement duration. */
export async function applyCapturedPayment(paymentId: string, checkoutId: string, expectedUserId?: string) {
  const checkout = await prisma.billingCheckout.findUnique({ where: { id: checkoutId } });
  if (!checkout || (expectedUserId && checkout.userId !== expectedUserId)) throw new ServiceError("Checkout does not belong to this account.", 403);
  if (!isPlanId(checkout.planId) || !isPricingCurrency(checkout.currency) || !isBillingInterval(checkout.interval)) throw new ServiceError("Invalid billing configuration.", 409);
  const interval = checkout.interval;
  const payment = await razorpayClient().payments.fetch(paymentId);
  if (payment.id !== undefined && payment.id !== paymentId) throw new ServiceError("Payment reference does not match.", 409);
  if (payment.status !== "captured" || payment.currency !== checkout.currency || Number(payment.amount) !== checkout.amount) throw new ServiceError("Payment is not captured for the expected amount and currency.", 409);
  if (!isSupportedCheckoutAmount(checkout.planId, checkout.currency, checkout.interval, checkout.amount)) throw new ServiceError("Checkout price no longer matches the catalogue. Contact support.", 409);

  let providerEnd: Date | null = null;
  let review: PaymentReview | undefined;
  let linkedBeforeFetch = false;
  if (checkout.kind === "subscription") {
    // A stop can finish between the provider lookup and the locked ledger write.
    linkedBeforeFetch = (await prisma.user.findUnique({
      where: { id: checkout.userId }, select: { razorpaySubscriptionId: true },
    }))?.razorpaySubscriptionId === checkoutId;
    const sub = await razorpayClient().subscriptions.fetch(checkoutId);
    if (sub.id !== undefined && sub.id !== checkoutId) throw new ServiceError("Subscription reference does not match.", 409);
    const expectedPlan = getRazorpayPlanId(checkout.planId, checkout.currency, checkout.interval);
    if (sub.plan_id !== expectedPlan) {
      // Environment IDs change for new prices; existing subscriptions retain their original provider plan.
      const plan = await razorpayClient().plans.fetch(sub.plan_id);
      if (Number(plan.item.amount) !== checkout.amount || plan.item.currency !== checkout.currency || plan.interval !== 1 || plan.period !== (interval === "annual" ? "yearly" : "monthly")) {
        throw new ServiceError("Subscription plan does not match this checkout.", 409);
      }
    }
    // A payment from another subscription must never renew this entitlement.
    if (!payment.invoice_id) throw new ServiceError("Subscription invoice is not available yet. Please retry.", 409);
    const invoice = await razorpayClient().invoices.fetch(payment.invoice_id) as { id?: string; subscription_id?: string; billing_end?: number | null };
    if (invoice.id !== undefined && invoice.id !== payment.invoice_id) throw new ServiceError("Invoice reference does not match.", 409);
    if (invoice.subscription_id !== checkoutId) throw new ServiceError("Payment is for a different subscription.", 403);
    if (sub.status === "cancelled" || sub.status === "completed" || sub.status === "halted") {
      // A late notification may be for an already applied invoice. The provider
      // can clear current_end when billing stops. Never infer new access here.
      review = { paymentId, checkoutId, userId: checkout.userId, status: sub.status };
    } else {
      if (!["active", "pending"].includes(sub.status)) throw new ServiceError("Subscription is not active for the expected plan.", 409);
      if (!sub.current_end) throw new ServiceError("Subscription billing period is not available yet.", 409);
      const paidAt = new Date(Number(payment.created_at) * 1000);
      const invoiceEnd = invoice.billing_end ? new Date(invoice.billing_end * 1000) : billingPeriodEnd(paidAt, interval);
      providerEnd = new Date(Math.min(Number(sub.current_end) * 1000, invoiceEnd.getTime()));
    }
  } else {
    if (payment.order_id !== checkoutId) throw new ServiceError("Payment is for a different order.", 403);
    const order = await razorpayClient().orders.fetch(checkoutId);
    if (order.notes?.userId !== checkout.userId || order.notes?.planId !== checkout.planId || order.currency !== checkout.currency || Number(order.amount) !== checkout.amount) throw new ServiceError("Order metadata does not match this checkout.", 403);
  }

  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${checkout.userId} FOR UPDATE`;
    const user = await tx.user.findUniqueOrThrow({ where: { id: checkout.userId } });
    // A refund may have been recorded since the provider lookup above.
    await tx.$queryRaw`SELECT "id" FROM "BillingCheckout" WHERE "id" = ${checkout.id} FOR UPDATE`;
    const applied = await tx.billingPayment.findUnique({ where: { id: paymentId } });
    if (applied) {
      if (applied.userId !== checkout.userId || applied.checkoutId !== checkoutId) throw new ServiceError("Payment has already been applied elsewhere.", 403);
      return { planId: checkout.planId, paidThrough: applied.paidThrough, newlyApplied: false };
    }
    const refunds = await tx.billingRefund.aggregate({
      where: { paymentId, checkoutId }, _sum: { amount: true },
    });
    if ((refunds._sum.amount ?? 0) >= checkout.amount)
      throw new ServiceError("This payment was refunded. No access was added.", 409);
    // Keep unconfirmed access out of the applied-payment ledger so an active
    // subscription can still reconcile the same payment on a subsequent retry.
    if (review) return { newlyApplied: false, review };
    // Stopping renewal clears the provider link, not the paid entitlement.
    // An older subscription may recover after a replacement checkout. Legacy
    // same-plan renewals can lack both a provider link and a prior ledger row.
    if (user.paidThrough && user.paidThrough > new Date()) {
      const overlaps = user.razorpaySubscriptionId
        ? user.razorpaySubscriptionId !== checkoutId
        : checkout.kind !== "subscription" || user.planId !== checkout.planId ||
          await tx.billingPayment.findFirst({
            where: { userId: user.id, checkoutId: { not: checkoutId }, paidThrough: user.paidThrough },
            select: { id: true },
          });
      if (overlaps) {
        const conflict: PaymentReview = { paymentId, checkoutId, userId: user.id, status: "overlap" };
        return { newlyApplied: false, review: conflict };
      }
    }
    const capturedAt = new Date(Number(payment.created_at) * 1000);
    // An old proof never creates a fresh month at replay time.
    const paidThrough = providerEnd ?? billingPeriodEnd(capturedAt, interval);
    // A late capture still belongs in payment history. Keep the invoice's own
    // end date and let the payment-keyed owner alert reconcile it once, without
    // replacing newer account access or sending a new-plan confirmation.
    await tx.billingPayment.create({ data: { id: paymentId, userId: checkout.userId, checkoutId, paidThrough } });
    if (user.subscribedAt && user.subscribedAt > capturedAt) return { planId: user.planId, paidThrough: user.paidThrough ?? paidThrough, newlyApplied: false };
    // Honour a captured invoice without restoring a concurrently removed renewal.
    const renewalStopped = linkedBeforeFetch && user.razorpaySubscriptionId !== checkoutId;
    const effectiveEnd = user.planId === checkout.planId && user.paidThrough && user.paidThrough > paidThrough ? user.paidThrough : paidThrough;
    await tx.user.update({ where: { id: checkout.userId }, data: {
      planId: checkout.planId, subscribedAt: capturedAt, paidThrough: effectiveEnd,
      ...(checkout.kind === "subscription" && !renewalStopped ? { razorpaySubscriptionId: checkoutId } : {}),
    } });
    return { planId: checkout.planId, paidThrough: effectiveEnd, newlyApplied: true };
  });
}
