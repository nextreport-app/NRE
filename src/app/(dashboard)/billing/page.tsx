import { formatUnambiguousDate } from "@/lib/client-date-format";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSubscriptionStatus } from "@/lib/subscription";
import { getPlanDisplayName } from "@/lib/plan-labels";
import { SubscribePlanCards } from "@/components/subscribe-plan-cards";
import { CancelSubscriptionButton } from "@/components/cancel-subscription-button";

const PLAN_LABELS: Record<string, string> = {
  trial: getPlanDisplayName("trial"),
  starter: getPlanDisplayName("starter"),
  professional: getPlanDisplayName("professional"),
  agency_plus: getPlanDisplayName("agency_plus"),
  cancelled: getPlanDisplayName("cancelled"),
};

function formatDate(date: Date): string {
  return formatUnambiguousDate(date);
}

/** Active (subscribed or admin override) / Trial / Expired — the badge the plan card leads with. */
function StatusBadge({ label, tone }: { label: string; tone: "success" | "accent" | "error" }) {
  const toneClasses =
    tone === "success"
      ? "bg-dash-success/15 text-dash-success"
      : tone === "accent"
        ? "bg-dash-accent/15 text-dash-accent"
        : "bg-dash-error/15 text-dash-error";
  return <span className={`${tone === "success" ? "nre-billing-active" : ""} rounded-full px-3 py-1 text-[13px] font-semibold ${toneClasses}`}>{label}</span>;
}

export const metadata = {
  title: "Billing",
  description: "Check your plan, access dates and renewal options.",
};

export default async function BillingPage() {
  const session = await auth();
  if (!session?.user) notFound();

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      name: true,
      email: true,
      planId: true,
      trialEndsAt: true, paidThrough: true, emailVerified: true,
      subscribedAt: true,
      trialReportsUsed: true,
      razorpaySubscriptionId: true,
    },
  });
  if (!user) notFound();

  const status = getSubscriptionStatus(user);

  const badge =
    status.isAdminOverride || status.isSubscribed
      ? { label: "Active", tone: "success" as const }
      : status.isTrialing && !status.isTrialExpired
        ? { label: "Trial", tone: "accent" as const }
        : { label: "Expired", tone: "error" as const };

  return (
    <div className="nre-billing-page mx-auto max-w-2xl">
      <h1 className="text-[24px] font-bold text-dash-ink">Billing</h1>
      <p className="mt-2 mb-6 text-sm text-dash-ink-secondary">Check your current plan, access dates and renewal options.</p>

      <div className="nre-page-card rounded-lg border border-dash-border bg-dash-card p-6">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-dash-ink-secondary">Current plan</p>
        <div className="flex items-center gap-3">
          <h2 className="text-[24px] font-bold text-dash-ink">{PLAN_LABELS[status.planId]}</h2>
          <StatusBadge label={badge.label} tone={badge.tone} />
        </div>

        {status.isAdminOverride && (
          <p className="mt-3 text-[15px] text-dash-ink-secondary">
            Full access granted via admin override (<code className="text-dash-ink-secondary">ADMIN_EMAILS</code>) — no
            subscription needed.
          </p>
        )}

        {!status.isAdminOverride && status.isTrialing && (
          <p className="mt-3 text-[15px] text-dash-ink-secondary">
            {status.isTrialExpired
              ? "Your trial has ended."
              : `Trial ends in ${status.trialDaysLeft} day${status.trialDaysLeft === 1 ? "" : "s"}, on ${formatDate(user.trialEndsAt)}.`}
          </p>
        )}

        {status.isSubscribed && (
          <p className="mt-3 text-[15px] text-dash-ink-secondary">
            {user.razorpaySubscriptionId
              ? "Recurring subscription — renews automatically each billing period until you cancel below."
              : "No automatic renewal. Access lasts until the paid-through date below."}
            {user.subscribedAt ? (
              <>
                {" "}
                Subscribed on {formatDate(user.subscribedAt)}.
              </>
            ) : null}
          </p>
        )}

        {user.paidThrough && <div className="mt-5 rounded-xl border border-dash-border bg-dash-bg p-4"><p className="text-xs font-medium text-dash-ink-secondary">Paid through</p><p className="mt-1 text-base font-semibold text-dash-ink">{formatDate(user.paidThrough)}</p></div>}
        {status.isTrialing && <p className="mt-2 text-sm text-dash-ink-secondary">{Math.min(user.trialReportsUsed, 10)} of 10 trial reports used · up to 3 active clients.</p>}
        {status.planId === "cancelled" && (
          <p className="mt-3 text-[15px] text-dash-ink-secondary">
            Your subscription was cancelled. Resubscribe any time to regain access.
          </p>
        )}

        {status.isBlocked && user.razorpaySubscriptionId && (
          <p className="mt-3 text-sm text-dash-ink">
            Your paid access has ended. Automatic billing may still resume. Stop auto-renewal below to prevent future charges.
          </p>
        )}

        {(status.isTrialing || status.isBlocked) && !user.razorpaySubscriptionId && (
          <div className="mt-6">
            <SubscribePlanCards userEmail={user.email} userName={user.name} />
          </div>
        )}

        {status.isSubscribed && !status.isAdminOverride && <p className="mt-6 text-sm text-dash-ink-secondary">Need a different plan? <a href="mailto:hello@nextreport.net" className="text-dash-accent underline">Contact support</a> to avoid overlapping subscriptions.</p>}

        {!status.isAdminOverride && user.razorpaySubscriptionId && (
          <div className="mt-6">
            <CancelSubscriptionButton />
          </div>
        )}
      </div>

      <Link href="/pricing" className="max-md:inline-flex max-md:min-h-11 max-md:items-center mt-4 inline-block text-[14px] text-dash-accent hover:underline">
        View plan details →
      </Link>
    </div>
  );
}
