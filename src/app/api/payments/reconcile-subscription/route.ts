import { auth } from "@/lib/auth";
import { confirmCheckout } from "@/lib/confirm-checkout";
import { prisma } from "@/lib/prisma";
import { razorpayClient } from "@/lib/razorpay";
import { ServiceError } from "@/lib/service-error";
import { enforceRateLimit } from "@/lib/usage-rate-limit";

const pending = () => Response.json({ pending: true }, { status: 202 });

/**
 * Mandate approval can return a zero-value authorization. Independently refresh
 * the signed-in user's current checkout from Razorpay. No browser payment ID,
 * callback signature, amount or plan is accepted as evidence of payment.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user;
  const throttle = await enforceRateLimit("subscription-refresh", user.id, 10, 60);
  if (throttle) return throttle;
  const body = await req.json().catch(() => null);
  if (!body || Object.keys(body).length !== 1 || typeof body.checkoutId !== "string" ||
      !/^sub_[A-Za-z0-9]{1,64}$/.test(body.checkoutId)) {
    return Response.json({ error: "Invalid checkout" }, { status: 400 });
  }

  const checkout = await prisma.billingCheckout.findFirst({
    where: { userId: user.id }, orderBy: { createdAt: "desc" },
  });
  if (!checkout || checkout.kind !== "subscription" || checkout.id !== body.checkoutId) {
    return Response.json({ error: "Checkout unavailable" }, { status: 404 });
  }
  try {
    const provider = razorpayClient();
    const sub = await provider.subscriptions.fetch(checkout.id);
    if (sub.id !== checkout.id || sub.notes?.userId !== user.id || sub.notes?.planId !== checkout.planId ||
        sub.status !== "active" || !sub.current_end || Number(sub.current_end) * 1000 <= Date.now()) return pending();

    const { items } = await provider.invoices.all({ subscription_id: checkout.id, count: 10 });
    const invoice = items.find(i => "subscription_id" in i && i.subscription_id === checkout.id &&
      i.status === "paid" && i.currency === checkout.currency && Number(i.amount) === checkout.amount &&
      i.payment_id && "billing_end" in i && Number(i.billing_end) === Number(sub.current_end));
    if (!invoice?.payment_id) return pending();

    // Re-fetch the capture, validate its invoice, owner, price and plan and
    // serialize against webhook deliveries and refunds using the same ledger.
    return await confirmCheckout(user, checkout.id, invoice.payment_id);
  } catch (err) {
    if (err instanceof ServiceError && err.status === 409) return pending();
    return Response.json({ error: "Could not confirm subscription" }, { status: 503 });
  }
}
