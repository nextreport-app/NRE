import { getSubscriptionStatus } from "@/lib/subscription";
import { getPlanDisplayName } from "@/lib/plan-labels";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { adminAccess } from "@/lib/admin-access";

export const metadata = {
  title: "Product metrics (admin)",
  description: "Review account activity, report usage and product adoption.",
  robots: { index: false, follow: false },
};

function formatDate(d: Date) {
  return d.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
}

export default async function AdminMetricsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const session = await auth();
  if ((await adminAccess(session)) !== "allowed") notFound();

  const query = await searchParams;
  const q = (query.q ?? "").trim().slice(0, 120);
  const page = Math.max(
    1,
    Math.min(10000, Math.floor(Number(query.page) || 1)),
  );
  const where = q
    ? {
        OR: [
          { email: { contains: q, mode: "insensitive" as const } },
          { name: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : {};
  const matchingCount = await prisma.user.count({ where });
  const [
    signupCount,
    completionTotals,
    activatedUserCount,
    paidAccounts,
    paymentGroups,
    users,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.aggregate({ _sum: { totalCompletedReports: true } }),
    prisma.user.count({ where: { totalCompletedReports: { gt: 0 } } }),
    prisma.user.findMany({
      where: {
        planId: { in: ["starter", "professional", "agency_plus"] },
        paidThrough: { gt: new Date() },
      },
      select: {
        email: true,
        emailVerified: true,
        planId: true,
        paidThrough: true,
        trialEndsAt: true,
      },
    }),
    prisma.billingPayment.groupBy({ by: ["userId"], _count: { _all: true } }),
    prisma.user.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      where,
      take: 50,
      skip: (page - 1) * 50,
      select: {
        id: true,
        email: true,
        name: true,
        createdAt: true,
        planId: true,
        emailVerified: true,
        trialEndsAt: true,
        paidThrough: true,
        subscribedAt: true,
        lastLoginAt: true,
        totalCompletedReports: true,
        firstCompletedReportAt: true,
        firstReportDateEstimated: true,
        reportHistoryIncomplete: true,
        clients: {
          select: {
            _count: { select: { reports: { where: { status: "COMPLETE" } } } },
          },
        },
      },
    }),
  ]);
  const activePaidCount = paidAccounts.filter((user) => {
    const status = getSubscriptionStatus(user);
    return status.isSubscribed && !status.isAdminOverride;
  }).length;
  const payments = new Map(
    paymentGroups.map((group) => [group.userId, group._count._all]),
  );
  const rows = users.map((user) => {
    const status = getSubscriptionStatus(user);
    return {
      ...user,
      status,
      reportCount: user.totalCompletedReports,
      firstReportAt: user.firstCompletedReportAt,
      firstEstimated: user.firstReportDateEstimated,
      storedReports: user.clients.reduce(
        (sum, client) => sum + client._count.reports,
        0,
      ),
      paymentCount: payments.get(user.id) ?? 0,
      access: status.isAdminOverride
        ? "Admin access"
        : status.isSubscribed
          ? "Paid access active"
          : status.isTrialing && !status.isTrialExpired
            ? "Trial active"
            : "Access expired",
    };
  });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin"
            className="mb-3 inline-block text-sm font-semibold text-dash-accent"
          >
            ← Admin workspace
          </Link>
          <h1 className="text-2xl font-semibold text-dash-ink">
            Product metrics
          </h1>
          <p className="mt-1 text-sm text-dash-ink-secondary">
            Recorded activity across accounts, including staff and test
            accounts. Times in IST.
          </p>
        </div>
        <Link
          href="/admin/support"
          className="text-sm font-medium text-dash-accent hover:underline"
        >
          Support tickets →
        </Link>
      </div>

      <dl className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-dash-border bg-dash-card p-4">
          <dt className="text-xs font-semibold uppercase tracking-wide text-dash-ink-muted">
            Registered accounts
          </dt>
          <dd className="mt-1 text-2xl font-bold text-dash-ink">
            {signupCount}
          </dd>
        </div>
        <div className="rounded-lg border border-dash-border bg-dash-card p-4">
          <dt className="text-xs font-semibold uppercase tracking-wide text-dash-ink-muted">
            Users with ≥1 report
          </dt>
          <dd className="mt-1 text-2xl font-bold text-dash-ink">
            {activatedUserCount}
          </dd>
        </div>
        <div className="rounded-lg border border-dash-border bg-dash-card p-4">
          <dt className="text-xs font-semibold uppercase tracking-wide text-dash-ink-muted">
            Recorded completed reports
          </dt>
          <dd className="mt-1 text-2xl font-bold text-dash-ink">
            {completionTotals._sum.totalCompletedReports ?? 0}
          </dd>
        </div>
        <div className="rounded-lg border border-dash-border bg-dash-card p-4">
          <dt className="text-xs font-semibold uppercase tracking-wide text-dash-ink-muted">
            Active paid accounts
          </dt>
          <dd className="mt-1 text-2xl font-bold text-dash-ink">
            {activePaidCount}
          </dd>
          <p className="mt-1 text-xs text-dash-ink-muted">
            Excludes admin access overrides
          </p>
        </div>
      </dl>
      <p className="mt-4 text-sm leading-relaxed text-dash-ink-secondary">
        Report totals persist after files and completion records expire.
        Existing accounts are backfilled from surviving data and may have gaps;
        legacy first-report dates are marked as estimates. Last login is
        recorded from this update onward.
      </p>

      <form action="/admin/metrics" className="mt-8 flex flex-wrap gap-3">
        <input
          name="q"
          defaultValue={q}
          aria-label="Search users"
          placeholder="Search name or email"
          className="min-h-11 min-w-0 rounded-lg border border-dash-border bg-dash-card px-3"
        />
        <button className="nre-account-primary rounded-lg bg-dash-accent px-4 py-2 text-white">
          Search users
        </button>
        <Link href="/admin/metrics" className="self-center text-dash-accent">
          Reset
        </Link>
      </form>
      <p className="mt-3 text-xs text-dash-ink-muted">
        {matchingCount} matching accounts. Totals above cover all accounts.
      </p>
      <p className="mt-4 text-xs text-dash-ink-muted">
        Scroll the table to see all account details. Recorded payments count
        captured payment records, not renewals inferred from plan names.
      </p>
      <div
        role="region"
        aria-label="Account metrics"
        tabIndex={0}
        className="mt-3 overflow-x-auto rounded-lg border border-dash-border"
      >
        <table className="min-w-[1050px] w-full text-left text-sm">
          <thead className="border-b border-dash-border bg-dash-card text-xs uppercase tracking-wide text-dash-ink-muted">
            <tr>
              {[
                "User / signup",
                "Plan / access dates",
                "Last login",
                "Reports",
                "First recorded report",
                "Recorded payments",
              ].map((label) => (
                <th key={label} scope="col" className="px-4 py-3 font-semibold">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className="border-b border-dash-border last:border-0"
              >
                <td className="align-top px-4 py-3">
                  <p className="font-medium">{row.email}</p>
                  {row.name && (
                    <p className="text-dash-ink-secondary">{row.name}</p>
                  )}
                  <p className="mt-1 text-xs text-dash-ink-muted">
                    Joined {formatDate(row.createdAt)}
                  </p>
                </td>
                <td className="align-top px-4 py-3 text-dash-ink-secondary">
                  <p className="font-semibold">
                    {getPlanDisplayName(row.planId)}
                  </p>
                  <p>{row.access}</p>
                  <p className="text-xs">
                    {row.emailVerified ? "Verified email" : "Unverified email"}
                  </p>
                  <p className="mt-1 text-xs">
                    Trial ends {formatDate(row.trialEndsAt)}
                  </p>
                  {row.paidThrough && (
                    <p className="text-xs">
                      Paid through {formatDate(row.paidThrough)}
                    </p>
                  )}
                  {row.subscribedAt && (
                    <p className="mt-1 text-xs">
                      Subscribed {formatDate(row.subscribedAt)}
                    </p>
                  )}
                </td>
                <td className="align-top px-4 py-3 text-dash-ink-secondary">
                  {row.lastLoginAt
                    ? formatDate(row.lastLoginAt)
                    : "Not recorded yet"}
                </td>
                <td className="align-top px-4 py-3">
                  <p className="font-semibold">{row.reportCount}</p>
                  <p className="text-xs text-dash-ink-muted">
                    {row.storedReports} stored
                  </p>
                  {row.reportHistoryIncomplete && (
                    <p className="text-xs text-dash-ink-muted">
                      Earlier history incomplete
                    </p>
                  )}
                </td>
                <td className="align-top px-4 py-3 text-dash-ink-secondary">
                  {row.firstReportAt ? formatDate(row.firstReportAt) : "—"}
                  {row.firstEstimated && (
                    <p className="text-xs">Estimated legacy date</p>
                  )}
                </td>
                <td className="align-top px-4 py-3">{row.paymentCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-dash-ink-muted">
        Showing up to 50 accounts per page. Dates are in IST. Historical
        activity that was never recorded cannot be reconstructed here.
      </p>
      {rows.length === 0 && (
        <p className="mt-4 text-sm">No matching accounts.</p>
      )}
      <div className="mt-4 flex gap-4 text-sm">
        {page > 1 && (
          <Link
            href={`/admin/metrics?q=${encodeURIComponent(q)}&page=${page - 1}`}
          >
            ← Previous
          </Link>
        )}
        {page * 50 < matchingCount && (
          <Link
            href={`/admin/metrics?q=${encodeURIComponent(q)}&page=${page + 1}`}
          >
            Next →
          </Link>
        )}
      </div>
    </div>
  );
}
