import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { ReportAreaNavigation } from "./report-area-navigation";
import { sourceLabel } from "@/lib/reporting-desk/model";
export async function ReportArchives({
  userId,
  search,
}: {
  userId: string;
  search: { client?: string; q?: string; page?: string };
}) {
  const q = (search.q ?? "").trim().slice(0, 100),
    where = {
      client: { userId, ...(search.client ? { id: search.client } : {}) },
      availableAt: { not: null },
      expiresAt: { gt: new Date() },
      ...(q
        ? {
            OR: [
              { clientName: { contains: q, mode: "insensitive" as const } },
              { displayName: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };
  const total = await prisma.reportArchive.count({ where }),
    pages = Math.max(1, Math.ceil(total / 20)),
    page = Math.min(pages, Math.max(1, Math.floor(Number(search.page)) || 1));
  const rows = await prisma.reportArchive.findMany({
    where,
    orderBy: [{ availableAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * 20,
    take: 20,
    select: {
      id: true,
      clientName: true,
      displayName: true,
      reportPlatform: true,
      reportType: true,
      periodLabel: true,
      sentAt: true,
      sendCount: true,
      availableAt: true,
      expiresAt: true,
      revokedAt: true,
      _count: { select: { deliveries: true } },
    },
  });
  const href = (n: number) =>
    `/reports?${new URLSearchParams({ tab: "archives", ...(q ? { q } : {}), ...(search.client ? { client: search.client } : {}), page: String(n) })}`;
  return (
    <main className="nre-reports-page mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <ReportAreaNavigation current="archives" />
      <h1 className="text-2xl font-bold">Preserved copies</h1>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        Exact saved report versions, separate from later edits. Newly prepared
        report emails preserve a copy automatically; you can also preserve a
        reviewed report without emailing it. Manual task acknowledgements alone
        do not identify or preserve a report.
      </p>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        PowerPoints up to 50 MB can be preserved. Copies follow your account’s
        report-retention period, counted from preserving or sending. Each copy
        shows its expiry; resending the same version can extend that date.
        Changing retention affects newly preserved versions.{" "}
        <Link className="underline" href="/account">
          Account retention settings
        </Link>
      </p>
      <form className="my-5 flex gap-2" role="search">
        <input type="hidden" name="tab" value="archives" />
        {search.client && (
          <input type="hidden" name="client" value={search.client} />
        )}
        <label className="sr-only" htmlFor="archive-search">
          Search preserved reports
        </label>
        <input
          id="archive-search"
          className="min-h-10 min-w-0 flex-1 rounded border border-dash-border bg-dash-card px-3"
          name="q"
          defaultValue={q}
          placeholder="Search clients or report names"
        />
        <button className="min-h-10 rounded border border-dash-border px-3 font-semibold">
          Search
        </button>
      </form>
      <div className="space-y-3">
        {rows.map((a) => (
          <article
            key={a.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dash-border bg-dash-card p-4"
          >
            <div className="min-w-0">
              <h2 className="break-words text-lg font-semibold">
                {a.clientName}
              </h2>
              <p className="break-words text-sm">
                {a.displayName ?? a.periodLabel} ·{" "}
                {sourceLabel(a.reportPlatform)}
              </p>
              <p className="mt-1 text-xs text-dash-ink-secondary">
                {a.periodLabel} ·{" "}
                {a.reportType.toLowerCase().replaceAll("_", " ")}
              </p>
              <p className="mt-1 text-xs text-dash-ink-secondary">
                {a.sentAt
                  ? `Last email accepted ${a.sentAt.toISOString().slice(0, 10)} UTC · ${a.sendCount} accepted send${a.sendCount === 1 ? "" : "s"}`
                  : a._count.deliveries
                    ? "Prepared for email delivery · acceptance not recorded"
                    : `Preserved manually ${a.availableAt!.toISOString().slice(0, 10)} UTC`}{" "}
                · expires {a.expiresAt.toISOString().slice(0, 10)} UTC
                {a.revokedAt ? " · shared link disabled" : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                className="inline-flex min-h-10 items-center rounded border border-dash-border bg-blue-600 px-3 py-2 text-sm font-semibold text-[#fff]"
                href={`/reports/archives/${a.id}`}
              >
                View preserved copy
              </Link>
              <a
                className="inline-flex min-h-10 items-center rounded border border-dash-border px-3 py-2 text-sm font-semibold"
                href={`/api/report-archives/${a.id}/download`}
              >
                Download PowerPoint
              </a>
            </div>
          </article>
        ))}
        {!rows.length && (
          <p className="rounded-lg border border-dash-border p-5">
            No preserved reports in this view yet. Open a saved report to
            preserve its reviewed version, or email it through NextReport.
          </p>
        )}
      </div>
      <div className="mt-5 flex items-center gap-4">
        {page > 1 && (
          <Link href={href(page - 1)} className="underline">
            Previous
          </Link>
        )}
        <span className="text-sm">
          Page {page} of {pages}
        </span>
        {page < pages && (
          <Link href={href(page + 1)} className="underline">
            Next
          </Link>
        )}
      </div>
    </main>
  );
}
