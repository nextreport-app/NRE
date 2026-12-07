import Link from "next/link";
import { TRIAL_REPORT_LIMIT } from "@/lib/launch-limits";
import { prisma } from "@/lib/prisma";
import {
  accountAccess,
  subscriptionAccountWhere,
  PAID_ACCOUNT_PLANS,
} from "@/lib/admin-subscription-accounts";
import { getPlanDisplayName } from "@/lib/plan-labels";
export type AccountQuery = {
  accounts?: string;
  q?: string;
  accountPage?: string;
  plan?: string;
  page?: string;
};
const date = (value: Date | null) =>
  value
    ? value.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
export async function AdminSubscriptionAccounts({
  query,
}: {
  query: AccountQuery;
}) {
  const now = new Date(),
    filter = ["paid", "trial", "ending", "expired"].includes(
      query.accounts ?? "",
    )
      ? query.accounts!
      : "all",
    q = (typeof query.q === "string" ? query.q : "").trim().slice(0, 120),
    plan = PAID_ACCOUNT_PLANS.includes(query.plan ?? "") ? query.plan! : "";
  const where = subscriptionAccountWhere(filter, q, plan, now);
  const total = await prisma.user.count({ where });
  const page = Math.min(
    Math.max(1, Math.floor(Number(query.accountPage) || 1)),
    Math.max(1, Math.ceil(total / 25)),
  );
  const users = await prisma.user.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 25,
    skip: (page - 1) * 25,
    select: {
      id: true,
      email: true,
      name: true,
      planId: true,
      createdAt: true,
      trialEndsAt: true,
      subscribedAt: true,
      paidThrough: true,
      razorpaySubscriptionId: true,
      emailVerified: true,
      lastLoginAt: true,
      totalCompletedReports: true,
      trialReportsUsed: true,
      _count: { select: { clients: true } },
    },
  });
  const payments = await prisma.billingPayment.groupBy({
    by: ["userId"],
    where: { userId: { in: users.map((user) => user.id) } },
    _count: { _all: true },
  });
  const counts = new Map(payments.map((row) => [row.userId, row._count._all]));
  const href = (changes: Record<string, string>) => {
    const params = new URLSearchParams({
      accounts: filter,
      ...(q ? { q } : {}),
      ...(plan ? { plan } : {}),
      ...(query.page ? { page: query.page } : {}),
      ...changes,
    });
    return `/admin/subscriptions?${params}#account-list`;
  };
  const button =
    "inline-flex min-h-10 items-center justify-center rounded-xl border border-dash-border px-3 py-2 text-sm font-semibold";
  return (
    <section
      id="account-list"
      className="mt-6 scroll-mt-6 rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5"
    >
      <h2 className="text-lg font-semibold">
        Customer accounts{" "}
        <span className="text-sm font-normal text-dash-ink-secondary">
          ({total})
        </span>
      </h2>
      <p className="mt-1 text-sm text-dash-ink-secondary">
        See who is on trial or has paid access. Owner/admin accounts are
        excluded. All dates are IST.
      </p>
      <nav
        aria-label="Filter subscription accounts"
        className="mt-4 flex flex-wrap gap-2"
      >
        {[
          ["all", "All"],
          ["paid", "Paid access"],
          ["trial", "Active trials"],
          ["ending", "Trials ending in 3 days"],
          ["expired", "Expired / cancelled"],
        ].map(([value, label]) => (
          <Link
            key={value}
            aria-current={value === filter ? "page" : undefined}
            href={href({ accounts: value, accountPage: "1" })}
            className={`${button} ${value === filter ? "bg-dash-bg text-dash-accent" : "text-dash-ink-secondary"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <form
        action="/admin/subscriptions#account-list"
        className="mt-4 flex flex-wrap items-end gap-3"
      >
        <input type="hidden" name="accounts" value={filter} />
        {query.page && <input type="hidden" name="page" value={query.page} />}
        <label className="min-w-0 flex-1 text-sm font-medium">
          Find an account
          <input
            name="q"
            defaultValue={q}
            placeholder="Email address or name"
            maxLength={120}
            className="mt-1 min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-3 py-2"
          />
        </label>
        <label className="text-sm font-medium">
          Plan
          <select
            name="plan"
            defaultValue={plan}
            className="mt-1 min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-3 py-2"
          >
            <option value="">All plans</option>
            {PAID_ACCOUNT_PLANS.map((value) => (
              <option value={value} key={value}>
                {getPlanDisplayName(value)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={button}>
          Search
        </button>
        {(q || plan) && (
          <Link
            className={button}
            href={href({ q: "", plan: "", accountPage: "1" })}
          >
            Clear
          </Link>
        )}
      </form>
      {!users.length ? (
        <p className="py-8 text-sm text-dash-ink-secondary">
          No customer accounts match these filters.
        </p>
      ) : (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-sm">
            <caption className="sr-only">
              Customer subscription and trial details
            </caption>
            <thead>
              <tr className="border-b border-dash-border text-xs text-dash-ink-secondary">
                {[
                  "Account",
                  "Plan & access",
                  "Trial dates",
                  "Subscription",
                  "Activity",
                ].map((label) => (
                  <th key={label} scope="col" className="px-3 py-3">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((user) => {
                const status = accountAccess(user, now),
                  count = counts.get(user.id) ?? 0;
                return (
                  <tr
                    key={user.id}
                    className="border-b border-dash-border last:border-0 align-top"
                  >
                    <td className="px-3 py-4">
                      <p className="font-semibold break-all">{user.email}</p>
                      <p className="mt-1">{user.name || "—"}</p>
                      <p className="mt-2 text-xs text-dash-ink-secondary">
                        {user.emailVerified
                          ? "Email verified"
                          : "Email not verified"}
                      </p>
                    </td>
                    <td className="px-3 py-4">
                      <p className="font-semibold">
                        {getPlanDisplayName(user.planId)}
                      </p>
                      <p className="mt-1">{status}</p>
                      {status === "Trial" && (
                        <p className="mt-2 text-xs text-dash-ink-secondary">
                          {Math.ceil(
                            (user.trialEndsAt.getTime() - now.getTime()) /
                              86400000,
                          )}{" "}
                          day(s) remaining
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-4">
                      <p>Started: {date(user.createdAt)}</p>
                      <p className="mt-2">Ends: {date(user.trialEndsAt)}</p>
                    </td>
                    <td className="px-3 py-4">
                      <p>Subscription date: {date(user.subscribedAt)}</p>
                      <p className="mt-2">
                        Paid through: {date(user.paidThrough)}
                      </p>
                      <p className="mt-2 text-xs text-dash-ink-secondary">
                        {count
                          ? `${count} confirmed payment(s) recorded`
                          : "No confirmed payment recorded"}
                      </p>
                      {user.planId !== "trial" && (
                        <p className="mt-1 text-xs text-dash-ink-secondary">
                          {user.razorpaySubscriptionId
                            ? "Recurring subscription linked"
                            : "No recurring subscription linked"}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-4">
                      <p>Last login: {date(user.lastLoginAt)}</p>
                      <p className="mt-2">
                        {user._count.clients} client(s) ·{" "}
                        {user.totalCompletedReports} report(s)
                      </p>
                      {user.planId === "trial" && (
                        <p className="mt-2 text-xs text-dash-ink-secondary">
                          {user.trialReportsUsed} / {TRIAL_REPORT_LIMIT} trial
                          reports used
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <nav
        aria-label="Customer account pages"
        className="mt-4 flex flex-wrap items-center justify-between gap-3"
      >
        {page > 1 ? (
          <Link
            className={button}
            href={href({ accountPage: String(page - 1) })}
          >
            Previous accounts
          </Link>
        ) : (
          <span />
        )}
        <span className="text-sm text-dash-ink-secondary">
          Page {page} of {Math.max(1, Math.ceil(total / 25))}
        </span>
        {page * 25 < total ? (
          <Link
            className={button}
            href={href({ accountPage: String(page + 1) })}
          >
            Next accounts
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </section>
  );
}
