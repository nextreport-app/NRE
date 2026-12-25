import { AdminSupportAction } from "@/components/admin-support-action";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { adminAccess } from "@/lib/admin-access";

export const metadata = {
  title: "Support tickets (admin)",
  description: "Review and respond to support requests.",
  robots: { index: false, follow: false },
};

function formatDate(d: Date) {
  return d.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
}

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string }>;
}) {
  const session = await auth();
  if ((await adminAccess(session)) !== "allowed") notFound();

  const query = await searchParams;
  const status = query.status === "CLOSED" ? "CLOSED" : "OPEN";
  const q = (query.q ?? "").trim().slice(0, 120);
  const page = Math.max(
    1,
    Math.min(10000, Math.floor(Number(query.page) || 1)),
  );
  const where = {
    status,
    ...(q
      ? {
          OR: [
            { email: { contains: q, mode: "insensitive" as const } },
            { message: { contains: q, mode: "insensitive" as const } },
            { clientName: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  } as const;
  const count = await prisma.supportTicket.count({ where });
  const tickets = await prisma.supportTicket.findMany({
    orderBy: { createdAt: "desc" },
    where,
    take: 50,
    skip: (page - 1) * 50,
    include: { user: { select: { email: true, name: true } } },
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
            Support tickets
          </h1>
          <p className="mt-1 text-sm text-dash-ink-secondary">
            {count} {status.toLowerCase()} tickets · times in IST.
          </p>
        </div>
        <Link
          href="/admin/metrics"
          className="text-sm font-medium text-dash-accent hover:underline"
        >
          Product metrics →
        </Link>
      </div>

      <form className="mt-6 flex flex-wrap gap-3" action="/admin/support">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search email, client or message"
          aria-label="Search tickets"
          className="min-h-11 min-w-0 rounded-lg border border-dash-border bg-dash-card px-3"
        />
        <select
          name="status"
          defaultValue={status}
          aria-label="Ticket status"
          className="min-h-11 rounded-lg border border-dash-border bg-dash-card px-3"
        >
          <option value="OPEN">Open tickets</option>
          <option value="CLOSED">Closed tickets</option>
        </select>
        <button className="nre-account-primary rounded-lg bg-dash-accent px-4 py-2 text-white">
          Apply filters
        </button>
      </form>
      {tickets.length === 0 ? (
        <p className="mt-8 text-sm text-dash-ink-muted">No tickets yet.</p>
      ) : (
        <ul className="mt-8 space-y-4">
          {tickets.map((t) => (
            <li
              key={t.id}
              className="rounded-lg border border-dash-border bg-dash-card p-5 text-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium text-dash-ink">{t.category}</p>
                  <p className="mt-0.5 text-dash-ink-secondary">
                    {t.name} ·{" "}
                    <a
                      className="text-dash-accent underline"
                      href={`mailto:${t.email}`}
                    >
                      {t.email}
                    </a>
                    {t.phone ? ` · ${t.phone}` : ""}
                  </p>
                </div>
                <span className="rounded-full border border-dash-border px-2 py-0.5 text-xs text-dash-ink-muted">
                  {t.status}
                </span>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-dash-ink-secondary">
                {t.message}
              </p>
              <dl className="mt-3 grid gap-1 text-xs text-dash-ink-muted sm:grid-cols-2">
                <div>
                  <dt className="inline font-medium text-dash-ink-secondary">
                    Plan:{" "}
                  </dt>
                  <dd className="inline">{t.planId}</dd>
                </div>
                <div>
                  <dt className="inline font-medium text-dash-ink-secondary">
                    Submitted:{" "}
                  </dt>
                  <dd className="inline">{formatDate(t.createdAt)}</dd>
                </div>
                {t.clientName && (
                  <div>
                    <dt className="inline font-medium text-dash-ink-secondary">
                      Client:{" "}
                    </dt>
                    <dd className="inline">{t.clientName}</dd>
                  </div>
                )}
                {t.reportDisplayName && (
                  <div>
                    <dt className="inline font-medium text-dash-ink-secondary">
                      Report:{" "}
                    </dt>
                    <dd className="inline">{t.reportDisplayName}</dd>
                  </div>
                )}
                {t.attachmentFileName && (
                  <div className="sm:col-span-2">
                    <dt className="inline font-medium text-dash-ink-secondary">
                      Attachment:{" "}
                    </dt>
                    <dd className="inline">
                      {t.attachmentUrl ? (
                        <a
                          href={`/api/admin/support/${t.id}/attachment`}
                          className="text-dash-accent underline"
                        >
                          Download {t.attachmentFileName}
                        </a>
                      ) : (
                        `${t.attachmentFileName} (file unavailable)`
                      )}
                    </dd>
                  </div>
                )}
              </dl>
              <p className="mt-2 text-xs text-dash-ink-muted">
                Account: {t.user.email} · Ticket ID: {t.id}
              </p>
              <p className="mt-2 text-xs text-dash-ink-muted">
                Last updated: {formatDate(t.updatedAt)} IST
              </p>
              <AdminSupportAction
                id={t.id}
                status={t.status}
                updatedAt={t.updatedAt.toISOString()}
              />
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex gap-4 text-sm">
        {page > 1 && (
          <Link
            href={`/admin/support?status=${status}&q=${encodeURIComponent(q)}&page=${page - 1}`}
          >
            ← Previous
          </Link>
        )}
        {page * 50 < count && (
          <Link
            href={`/admin/support?status=${status}&q=${encodeURIComponent(q)}&page=${page + 1}`}
          >
            Next →
          </Link>
        )}
      </div>
      <p className="mt-8 text-sm">
        <Link href="/admin" className="text-dash-accent hover:underline">
          ← Admin workspace
        </Link>
      </p>
    </div>
  );
}
