import Link from "next/link";
import {
  AdminSubscriptionAccounts,
  type AccountQuery,
} from "@/components/admin-subscription-accounts";
import { AdminBillingRefresh } from "@/components/admin-billing-refresh";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { adminAccess } from "@/lib/admin-access";
import { prisma } from "@/lib/prisma";
import { isAdminEmail } from "@/lib/subscription";
import { getPlanDisplayName } from "@/lib/plan-labels";
import {
  adminPaymentAlertKey,
  billingAmount,
  subscriptionAlertRecipients,
} from "@/lib/admin-billing-alerts";
import { TemplateReviewAccess } from "@/components/template-review-access";
export const metadata = {
  title: "Subscriptions and payments (admin)",
  description: "Review subscription payments and payment notifications.",
  robots: { index: false, follow: false },
};
const date = (value: Date) =>
  value.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
export default async function AdminSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<AccountQuery>;
}) {
  const session = await auth();
  if (!session?.user?.email) redirect("/admin/login");
  const access = await adminAccess(session);
  if (access !== "allowed")
    return (
      <TemplateReviewAccess
        email={session.user.email}
        returnTo="/admin/subscriptions"
        needsVerification={access === "unverified"}
      />
    );
  const query = await searchParams;
  const historyHref = (number: number) => {
    const params = new URLSearchParams({ page: String(number) });
    for (const key of ["accounts", "q", "plan", "accountPage"] as const) {
      const value = query[key];
      if (typeof value === "string" && value)
        params.set(key, value.slice(0, 120));
    }
    return `/admin/subscriptions?${params}#payment-history`;
  };
  const page = Math.max(
    1,
    Math.min(10000, Math.floor(Number(query.page) || 1)),
  );
  const [total, payments, active] = await Promise.all([
    prisma.billingPayment.count(),
    prisma.billingPayment.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * 25,
      take: 25,
    }),
    prisma.user.findMany({
      where: {
        planId: { in: ["starter", "professional", "agency_plus"] },
        paidThrough: { gt: new Date() },
      },
      select: { email: true, planId: true },
    }),
  ]);
  const [users, checkouts, alerts, refunds, recentRefunds] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: payments.map((payment) => payment.userId) } },
      select: { id: true, email: true, name: true },
    }),
    prisma.billingCheckout.findMany({
      where: { id: { in: payments.map((payment) => payment.checkoutId) } },
    }),
    prisma.emailDelivery.findMany({
      where: {
        key: {
          in: payments.map((payment) => adminPaymentAlertKey(payment.id)),
        },
      },
      select: { key: true, status: true },
    }),
    prisma.billingRefund.groupBy({
      by: ["paymentId"],
      where: { paymentId: { in: payments.map((payment) => payment.id) } },
      _sum: { amount: true },
    }),
    prisma.billingRefund.findMany({
      orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
      take: 25,
    }),
  ]);
  const refundedByPayment = new Map(refunds.map(row => [row.paymentId, row._sum.amount ?? 0]));
  const customer = new Map(users.map((user) => [user.id, user]));
  const checkout = new Map(checkouts.map((row) => [row.id, row]));
  const delivery = new Map(alerts.map((row) => [row.key, row.status]));
  const paid = active.filter((user) => !isAdminEmail(user.email));
  const button =
    "inline-flex min-h-11 items-center justify-center rounded-xl border border-dash-border bg-dash-card px-4 py-2 text-sm font-semibold text-dash-accent";
  return (
    <div className="nre-account-page mx-auto max-w-6xl">
      <Link href="/admin" className="text-sm text-dash-accent">
        ← Admin workspace
      </Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Subscriptions &amp; payments</h1>
          <p className="mt-2 text-sm text-dash-ink-secondary">
            Confirmed purchases and renewals. Times shown in IST.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <AdminBillingRefresh />
          <a
            href="https://dashboard.razorpay.com/app/payments"
            target="_blank"
            rel="noopener noreferrer"
            className={button}
          >
            Open Razorpay ↗
          </a>
        </div>
      </div>
      <section
        aria-label="Active paid plans"
        className="mt-6 grid gap-4 sm:grid-cols-3"
      >
        {["starter", "professional", "agency_plus"].map((plan) => (
          <article
            key={plan}
            className="rounded-2xl border border-dash-border bg-dash-card p-5"
          >
            <h2 className="text-sm font-semibold">
              <Link
                href={`/admin/subscriptions?accounts=paid&plan=${plan}#account-list`}
              >
                {getPlanDisplayName(plan)} →
              </Link>
            </h2>
            <div className="mt-2 text-3xl font-bold">
              {paid.filter((user) => user.planId === plan).length}
            </div>
            <p className="mt-1 text-xs text-dash-ink-secondary">
              Accounts with active paid access
            </p>
          </article>
        ))}
      </section>
      <aside className="mt-5 rounded-xl border border-dash-border bg-dash-card p-4 text-sm">
        <p>
          Payment email notifications:{" "}
          <strong className="break-all">
            {subscriptionAlertRecipients().join(", ")}
          </strong>
        </p>
        {!process.env.RESEND_API_KEY && (
          <p className="nre-dash-status nre-dash-status--warn mt-2">
            Email sending needs configuration. Payments still appear below.
          </p>
        )}
      </aside>
      {await AdminSubscriptionAccounts({ query })}
      {recentRefunds.length > 0 && (
        <details className="mt-6 rounded-2xl border border-dash-border bg-dash-card p-4">
          <summary className="cursor-pointer font-semibold">Recent processed refunds</summary>
          <p className="my-2 text-sm text-dash-ink-secondary">
            Latest 25 recorded refunds, including those received before payment confirmation.
            A full refund removes the time covered by that payment. Partial refunds leave access unchanged. Stop automatic renewal separately.
          </p>
          <ul className="divide-y divide-dash-border text-sm">
            {recentRefunds.map(refund => (
              <li key={refund.id} className="break-words py-2">
                {billingAmount(refund.amount, refund.currency)} · {date(refund.recordedAt)}
                <p className="break-all">{refund.id} · {refund.paymentId} · {refund.checkoutId}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
      <section
        id="payment-history"
        className="mt-6 scroll-mt-6 rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5"
      >
        <h2 className="text-lg font-semibold">
          Payment history{" "}
          <span className="text-sm font-normal text-dash-ink-secondary">
            ({total})
          </span>
        </h2>
        <p className="mt-1 text-xs text-dash-ink-secondary">
          Plan and amount reflect each purchase. Recorded time is when
          NextReport confirmed the payment.
        </p>
        {!payments.length ? (
          <p className="py-8 text-sm text-dash-ink-secondary">
            No confirmed payments recorded yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <caption className="sr-only">
                Confirmed subscription payments
              </caption>
              <thead>
                <tr className="border-b border-dash-border text-xs text-dash-ink-secondary">
                  {[
                    "Customer",
                    "Purchased plan",
                    "Amount",
                    "Recorded",
                    "Paid through",
                    "Payment email",
                  ].map((label) => (
                    <th key={label} scope="col" className="px-3 py-3">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => {
                  const refunded = refundedByPayment.get(payment.id) ?? 0;
                  const user = customer.get(payment.userId),
                    purchase = checkout.get(payment.checkoutId),
                    status = delivery.get(adminPaymentAlertKey(payment.id));
                  return (
                    <tr
                      key={payment.id}
                      className="border-b border-dash-border last:border-0"
                    >
                      <td className="px-3 py-4">
                        <p className="font-semibold">{user?.name || "—"}</p>
                        <p className="break-all">
                          {user?.email ?? "Account removed"}
                        </p>
                        <p className="mt-1 text-xs text-dash-ink-secondary">
                          {payment.id}
                        </p>
                      </td>
                      <td className="px-3 py-4">
                        {purchase
                          ? getPlanDisplayName(purchase.planId)
                          : "Unavailable"}
                        <p className="mt-1 text-xs text-dash-ink-secondary">
                          {purchase?.interval === "annual"
                            ? "Annual"
                            : purchase
                              ? "Monthly"
                              : ""}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-4">
                        {purchase
                          ? billingAmount(purchase.amount, purchase.currency)
                          : "—"}
                        {purchase && refunded > 0 && (
                          <div className="mt-1 text-xs text-dash-ink-secondary">
                            <p>{refunded === purchase.amount ? "Fully refunded" : "Partially refunded"} · {billingAmount(refunded, purchase.currency)}</p>
                            <p>After refunds · {billingAmount(purchase.amount - refunded, purchase.currency)}</p>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-4">{date(payment.createdAt)}</td>
                      <td className="px-3 py-4">{date(payment.paidThrough)}</td>
                      <td className="px-3 py-4">
                        {status === "ACCEPTED"
                          ? "Sent to email provider"
                          : status === "REVIEW"
                            ? "Needs review"
                            : status === "CANCELLED"
                              ? "Cancelled"
                              : status
                                ? "Pending / retrying"
                                : "Not tracked (earlier payment)"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <nav
          aria-label="Payment history pages"
          className="mt-5 flex flex-wrap items-center justify-between gap-3"
        >
          {page > 1 ? (
            <Link className={button} href={historyHref(page - 1)}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-dash-ink-secondary">
            Page {page} of {Math.max(1, Math.ceil(total / 25))}
          </span>
          {page * 25 < total ? (
            <Link className={button} href={historyHref(page + 1)}>
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      </section>
    </div>
  );
}
