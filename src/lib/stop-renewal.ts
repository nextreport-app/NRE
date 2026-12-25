import { prisma } from "@/lib/prisma";
import { razorpayClient } from "@/lib/razorpay";
import { ServiceError } from "@/lib/service-error";

/** Cancel provider billing now. Paid access is determined separately by paidThrough. */
export async function stopRenewal(id: string) {
  const readLink = async () => (await prisma.user.findUnique({
    where: { id }, select: { razorpaySubscriptionId: true },
  }))?.razorpaySubscriptionId;
  const sid = await readLink();
  if (!sid) return;

  const provider = razorpayClient().subscriptions;
  const stopped = (sub: { id: string; status: string }) =>
    sub.id === sid && ["cancelled", "completed", "expired"].includes(sub.status);

  // A timeout can follow a successful stop. Reconcile once without another POST.
  const result = await provider.cancel(sid, false).catch(() => null);
  if (!result || !stopped(result)) {
    const current = await provider.fetch(sid).catch(() => null);
    if (!current || !stopped(current)) {
      throw new ServiceError("Could not confirm that automatic renewal stopped. Refresh Billing and try again or contact support.", 503);
    }
  }

  // A webhook may already have cleared the link. Never detach a replacement.
  const cleared = await prisma.user.updateMany({
    where: { id, razorpaySubscriptionId: sid },
    data: { razorpaySubscriptionId: null },
  });
  if (cleared.count === 0 && await readLink()) {
    throw new ServiceError("Your subscription changed during cancellation. Refresh Billing to review your current renewal.", 409);
  }
}
