import { sendAdminPaymentAlert, sendAdminPaymentReview } from "@/lib/admin-billing-alerts";
import { sendSubscriptionConfirmedEmail } from "@/lib/billing-user-emails";
import { ServiceError } from "@/lib/service-error";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { razorpayClient, verifyWebhookSignature } from "@/lib/razorpay";
import { reconcileProcessedRefund } from "@/lib/billing-refunds";
import { applyCapturedPayment } from "@/lib/billing-entitlements";
import { apiErrorResponse } from "@/lib/api-error";

/** Authenticate raw bytes, then fetch authoritative provider state. Failures return non-2xx for retry. */
export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: "Webhooks are not configured" }, { status: 503 });
  const raw = await req.text();
  const signature = req.headers.get("x-razorpay-signature");
  if (!signature || !verifyWebhookSignature(raw, signature, secret)) return NextResponse.json({ error: "Signature mismatch" }, { status: 400 });
  try {
    const body = JSON.parse(raw);
    const paymentId = body.payload?.payment?.entity?.id;
    if (body.event === "refund.processed") {
      const refund = body.payload?.refund?.entity;
      await reconcileProcessedRefund(refund?.id, refund?.payment_id, paymentId);
      return NextResponse.json({ received: true });
    }
    const subscriptionId = body.payload?.subscription?.entity?.id;
    if ((body.event === "payment.captured" || body.event === "subscription.charged") && typeof paymentId === "string") {
      const payment = await razorpayClient().payments.fetch(paymentId);
      let checkoutId = payment.order_id;
      if (payment.invoice_id) {
        const invoice = await razorpayClient().invoices.fetch(payment.invoice_id) as { subscription_id?: string };
        if (invoice.subscription_id) checkoutId = invoice.subscription_id;
      }
      if (!checkoutId) throw new Error("Captured payment has no resolvable checkout.");
      // Ignore unrelated payments in a shared Razorpay account, but log for reconciliation.
      const checkout = await prisma.billingCheckout.findUnique({ where: { id: checkoutId } });
      if (checkout) {
        // A delayed capture after a full refund cannot activate paid access.
        if (payment.status === "refunded") {
          const total = await prisma.billingRefund.aggregate({
            where: { paymentId, checkoutId }, _sum: { amount: true },
          });
          if (total._sum.amount !== checkout.amount)
            throw new ServiceError("Awaiting processed refund records.", 503);
          return NextResponse.json({ received: true, refunded: true });
        }
        const entitlement = await applyCapturedPayment(paymentId, checkoutId);
        if (entitlement.review) {
          await sendAdminPaymentReview(entitlement.review);
          // Halted subscriptions may resume. Allow a retry to apply a verified
          // invoice after recovery. Completed and cancelled ones need review.
          if (entitlement.review.status === "halted") throw new ServiceError("Subscription is halted. Please retry.", 409);
          return NextResponse.json({ received: true, reviewRequired: true });
        }
        if (entitlement.newlyApplied) {
          const user = await prisma.user.findUnique({ where: { id: checkout.userId }, select: { email: true, name: true } });
          if (user) {
            await sendSubscriptionConfirmedEmail({ userId: checkout.userId, paymentId, to: user.email, name: user.name, planId: entitlement.planId }).catch(err => console.error("[billing:confirmation-queue]", err));
          }
        }
        await sendAdminPaymentAlert(paymentId);
      }
      else throw new ServiceError("Checkout metadata is not available yet; retry or reconcile this payment.", 503);
    }
    if (["subscription.cancelled", "subscription.completed", "subscription.halted"].includes(body.event) && typeof subscriptionId === "string") {
      const live = await razorpayClient().subscriptions.fetch(subscriptionId);
      // A halted mandate can recover. Keep the owner’s stop control available.
      if (live.id === subscriptionId && ["cancelled", "completed", "expired"].includes(live.status)) {
        // A cancellation for an older checkout cannot clobber a newer subscription.
        // Keep already paid access until paidThrough; no new renewal is granted here.
        await prisma.user.updateMany({ where: { razorpaySubscriptionId: subscriptionId }, data: { razorpaySubscriptionId: null } });
      }
    }
    // authenticated/activated are not evidence of captured payment and grant no access.
    return NextResponse.json({ received: true });
  } catch (err) {
    if (err && typeof err === "object" && "statusCode" in err && err.statusCode === 429) {
      return NextResponse.json({ error: "Provider rate limit. Retry later." },
        { status: 503, headers: { "Retry-After": "60" } });
    }
    return apiErrorResponse(err, "payments:webhook");
  }
}
