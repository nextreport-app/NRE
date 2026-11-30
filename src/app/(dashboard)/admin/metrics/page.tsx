import { isAdminEmail } from "@/lib/subscription";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { adminAccess } from "@/lib/admin-access";

export const metadata = {
  title: "Product metrics (admin)",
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
  const [signupCount, completeReportCount, activatedUserCount, users] =
    await Promise.all([
      prisma.user.count(),
      prisma.report.count({ where: { status: "COMPLETE" } }),
      prisma.user.count({
        where: {
          clients: { some: { reports: { some: { status: "COMPLETE" } } } },
        },
      }),
      prisma.user.findMany({
        orderBy: { createdAt: "desc" },
        where,
        take: 50,
        skip: (page - 1) * 50,
        select: {
          email: true,
          name: true,
          createdAt: true,
          planId: true,
          emailVerified: true,
          clients: {
            select: {
              _count: {
                select: { reports: { where: { status: "COMPLETE" } } },
              },
              reports: {
                where: { status: "COMPLETE" },
                orderBy: { createdAt: "asc" },
                take: 1,
                select: { createdAt: true },
              },
            },
          },
        },
      }),
    ]);

  const rows = users.map((user) => {
    const completed = user.clients.flatMap((c) => c.reports);
    const reportCount = user.clients.reduce(
      (sum, client) => sum + client._count.reports,
      0,
    );
    const firstReportAt = completed.reduce<Date | null>(
      (first, report) =>
        !first || report.createdAt < first ? report.createdAt : first,
      null,
    );
    return {
      email: user.email,
      planId: user.planId,
      verified: !!user.emailVerified,
      admin: !!user.emailVerified && isAdminEmail(user.email),
      name: user.name,
      signedUpAt: user.createdAt,
      reportCount,
      firstReportAt,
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
            All-time totals across all accounts, including staff and test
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

      <dl className="mt-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-dash-border bg-dash-card p-4">
          <dt className="text-xs font-semibold uppercase tracking-wide text-dash-ink-muted">
            Signups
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
            Completed reports
          </dt>
          <dd className="mt-1 text-2xl font-bold text-dash-ink">
            {completeReportCount}
          </dd>
        </div>
      </dl>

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
        {matchingCount} matching accounts. Totals above remain all-time.
      </p>
      <div className="mt-5 overflow-x-auto rounded-lg border border-dash-border">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-dash-border bg-dash-card text-xs uppercase tracking-wide text-dash-ink-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">User</th>
              <th className="px-4 py-3 font-semibold">Plan / email</th>
              <th className="px-4 py-3 font-semibold">Signed up</th>
              <th className="px-4 py-3 font-semibold">Reports</th>
              <th className="px-4 py-3 font-semibold">First report</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.email}
                className="border-b border-dash-border last:border-0"
              >
                <td className="px-4 py-3">
                  <p className="font-medium text-dash-ink">{row.email}</p>
                  {row.name ? (
                    <p className="text-dash-ink-secondary">{row.name}</p>
                  ) : null}
                </td>
                <td className="px-4 py-3 text-dash-ink-secondary">
                  {row.admin ? "Admin" : row.planId}
                  <br />
                  {row.verified ? "Verified" : "Unverified"}
                </td>
                <td className="px-4 py-3 text-dash-ink-secondary">
                  {formatDate(row.signedUpAt)}
                </td>
                <td className="px-4 py-3 text-dash-ink">{row.reportCount}</td>
                <td className="px-4 py-3 text-dash-ink-secondary">
                  {row.firstReportAt ? formatDate(row.firstReportAt) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-dash-ink-muted">
        Showing up to 50 accounts per page. Plan is the saved account tier;
        report totals count retained completed reports.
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
