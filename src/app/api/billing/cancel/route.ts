import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { cancelRazorpaySubscription } from "@/lib/razorpay-subscriptions";

/** Stop future renewal while preserving the paid-through period. */
export async function POST() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const id = session.user.id;
    const readLink = () => prisma.user.findUnique({
      where: { id },
      select: { razorpaySubscriptionId: true },
    });
    const subscriptionId = (await readLink())?.razorpaySubscriptionId;
    if (!subscriptionId) return NextResponse.json({ ok: true });

    await cancelRazorpaySubscription(subscriptionId, true);
    // A webhook can unlink this renewal or a new checkout can replace it
    // while we wait for the provider. Never clear the replacement.
    const cleared = await prisma.user.updateMany({
      where: { id, razorpaySubscriptionId: subscriptionId },
      data: { razorpaySubscriptionId: null },
    });
    if (cleared.count === 0 && (await readLink())?.razorpaySubscriptionId) {
      return NextResponse.json(
        { error: "Your subscription changed during cancellation. Refresh Billing to review your current renewal." },
        { status: 409 },
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiErrorResponse(err, "billing:cancel");
  }
}
