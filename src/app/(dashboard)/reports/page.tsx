import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ReportLibraryActions } from "@/components/report-library-actions";
import { INBOX_VIEWS, type InboxView } from "@/lib/report-schedules/inbox";
import { ReportInbox } from "@/components/report-inbox";
import { ReportAreaNavigation } from "@/components/report-area-navigation";
import { formatReportGeneratedAt } from "@/lib/report-list-shared";
import { defaultReportDisplayName } from "@/lib/nre/report-display-name";
const PAGE_SIZE = 20;
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    q?: string;
    page?: string;
    view?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const sp = await searchParams;
  const scheduled = sp.tab === "scheduled";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const where = {
    client: { userId: session.user.id },
    status: "COMPLETE" as const,
    AND: [{ OR: [{ requiresApproval: false }, { approvedAt: { not: null } }] }],
    ...(q
      ? {
          OR: [
            { displayName: { contains: q, mode: "insensitive" as const } },
            {
              client: {
                accountName: { contains: q, mode: "insensitive" as const },
              },
            },
          ],
        }
      : {}),
  };
  const total = scheduled ? 0 : await prisma.report.count({ where });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requested =
    typeof sp.page === "string" && /^\d+$/.test(sp.page)
      ? Math.min(10000, Math.max(1, Number(sp.page)))
      : 1;
  const page = Math.min(requested, pages);
  const reports = scheduled
    ? []
    : await prisma.report.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          status: true,
          displayName: true,
          reportType: true,
          createdAt: true,
          weekStart: true,
          weekEnd: true,
          requiresApproval: true,
          approvedAt: true,
          filePath: true,
          shareToken: true,
          slidesUrl: true,
          client: { select: { id: true, accountName: true, timezone: true } },
        },
      });
  const pageHref = (n: number) => {
    const params = new URLSearchParams({
      ...(q ? { q } : {}),
      ...(n > 1 ? { page: String(n) } : {}),
    });
    return `/reports${params.size ? "?" + params.toString() : ""}`;
  };
  const returnHref = pageHref(page);
  const button =
    "inline-flex min-h-11 items-center justify-center rounded-xl border border-dash-border px-4 py-2 text-sm font-medium hover:bg-dash-card focus-visible:outline-2 focus-visible:outline-dash-accent";
  return (
    <div className="nre-reports-page mx-auto max-w-5xl text-dash-ink">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Reports</h1>
          <p className="mt-2 text-sm text-dash-ink-secondary">
            {scheduled
              ? "Review, approve and send scheduled reports."
              : "Completed reports, ready to view, download and share."}
          </p>
        </div>
        <Link href="/clients" className="nre-report-action-primary">
          Generate a report
        </Link>
      </div>
      <ReportAreaNavigation current={scheduled ? "scheduled" : "history"} />
      {scheduled ? (
        <ReportInbox
          embedded
          initialView={
            INBOX_VIEWS.includes(sp.view as InboxView)
              ? (sp.view as InboxView)
              : "todo"
          }
          initialQuery={q}
          initialPage={requested}
        />
      ) : (
        <>
          <form
            className="nre-report-library-search mb-4 flex flex-wrap gap-2"
            method="get"
          >
            <label className="min-w-0 flex-1">
              <span className="sr-only">Search reports or clients</span>
              <input
                name="q"
                defaultValue={q}
                placeholder="Search reports or clients…"
                maxLength={100}
                className="min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-4 py-2 text-sm"
              />
            </label>
            <button className={button} type="submit">
              Search
            </button>
            {q && (
              <Link href="/reports" className={button}>
                Clear
              </Link>
            )}
          </form>
          <p className="mb-3 text-xs text-dash-ink-secondary">
            {total} report{total === 1 ? "" : "s"} ready to use · newest first
          </p>
          {reports.length ? (
            <div className="space-y-3">
              {reports.map((report) => {
                const pendingApproval =
                  report.status === "COMPLETE" &&
                  report.requiresApproval &&
                  !report.approvedAt;
                const historyHref = `/clients/${report.client.id}/reports?back=${encodeURIComponent(returnHref)}`;
                return (
                  <article key={report.id} className="nre-report-library-card">
                    <div className="min-w-0">
                      <div className="nre-report-library-meta">
                        <Link
                          href={historyHref}
                          title={`All reports for ${report.client.accountName}`}
                        >
                          {report.client.accountName}{" "}
                          <span aria-hidden="true">›</span>
                        </Link>
                        <span>{report.reportType.replaceAll("_", " ")}</span>
                      </div>
                      <h2 className="mt-1 break-words text-base font-semibold">
                        {report.displayName ??
                          defaultReportDisplayName(
                            report.reportType,
                            report.weekStart,
                            report.weekEnd,
                          )}
                      </h2>
                      <p className="mt-2 text-[13px] text-dash-ink-secondary">
                        <time
                          dateTime={report.createdAt.toISOString()}
                          title={report.client.timezone}
                        >
                          Generated{" "}
                          {formatReportGeneratedAt(
                            report.createdAt.toISOString(),
                            report.client.timezone,
                          )}
                        </time>{" "}
                        ·{" "}
                        <span className="nre-report-status">
                          {pendingApproval
                            ? "Awaiting approval"
                            : {
                                COMPLETE: "Ready",
                                PENDING: "Queued",
                                GENERATING: "Generating",
                                FAILED: "Failed",
                              }[report.status]}
                        </span>
                      </p>
                    </div>
                    <ReportLibraryActions
                      clientId={report.client.id}
                      reportId={report.id}
                      shareToken={pendingApproval ? null : report.shareToken}
                      pending={pendingApproval}
                      hasFile={!!report.filePath}
                      back={returnHref}
                      slidesUrl={report.slidesUrl}
                      editable={report.reportType!=="COMPARISON"}
                    />
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dash-border bg-dash-card p-6 text-sm">
              <p>
                {q
                  ? "No reports match this search."
                  : "No reports generated yet."}
              </p>
              <Link
                href="/clients"
                className="mt-3 inline-block font-medium text-dash-accent"
              >
                Choose a client to generate a report →
              </Link>
            </div>
          )}
          {pages > 1 && (
            <nav
              aria-label="Report pages"
              className="mt-5 flex items-center justify-center gap-3"
            >
              {page > 1 && (
                <Link href={pageHref(page - 1)} className={button}>
                  Previous
                </Link>
              )}
              <span className="text-sm text-dash-ink-secondary">
                Page {page} of {pages}
              </span>
              {page < pages && (
                <Link href={pageHref(page + 1)} className={button}>
                  Next
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
