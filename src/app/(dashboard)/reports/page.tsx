import { libraryPeriodFilter, LIBRARY_SOURCES, sourceNames, LIBRARY_REPORT_SELECT, LIBRARY_REPORT_TYPES } from "@/lib/report-library/model";
import {ReportArchives} from "@/components/report-archives";
import { ReportingDesk } from "@/components/reporting-desk";
import { ClientDateInput } from "@/components/client-date-input";
import {automationHref} from "@/lib/report-schedules/navigation";
import Link from "next/link";
import { ReportClientChooser } from "@/components/report-client-chooser";
import { ScheduledReportsCard } from "@/components/scheduled-reports-card";
import { redirect, notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ReportLibraryGroups } from "@/components/report-library-groups";
import { INBOX_VIEWS, type InboxView } from "@/lib/report-schedules/inbox";
import { ReportInbox } from "@/components/report-inbox";
import { ReportAreaNavigation } from "@/components/report-area-navigation";
const PAGE_SIZE = 20;
type ReportQuery = {
  tab?: string;
  schedule?: string;
  q?: string;
  page?: string;
  view?: string;
  client?: string;
  task?: string;
  setup?: string;
  type?: string;
  period?: string;
  source?: string;
  from?: string;
  to?: string;
  resumeReport?: string;
};

// Only static labels reach the browser tab, even for searches and client deep links.
function reportsView(sp: ReportQuery) {
  if (sp.tab === "archives") return "archives";
  const legacyLibrary = [sp.client, sp.q, sp.source, sp.period, sp.type, sp.from, sp.to, sp.page, sp.resumeReport].some(Boolean);
  if (sp.tab === "todo" || (!sp.tab && !legacyLibrary && !sp.task)) return "desk";
  if (sp.tab === "automation") return "automation";
  if (sp.tab === "scheduled") return "scheduled";
  return sp.task === "create" ? "create" : "library";
}

const views = {
  desk: { title: "Report Desk", description: "Track upcoming and overdue reports and mark them as sent." },
  create: { title: "New report", description: "Create an ad report or combine saved reports for a full month." },
  automation: { title: "Automate reports", description: "Schedule recurring drafts for review. You decide when to send each report." },
  scheduled: { title: "Review drafts", description: "Review scheduled reports, check delivery status and resolve any issues." },
  library: { title: "Report library", description: "Find completed reports by client, report type or date." },
  archives: { title: "Saved report copies", description: "Find saved versions of your reports." },
};

type ReportsProps = { searchParams: Promise<ReportQuery> };

export async function generateMetadata({ searchParams }: ReportsProps) {
  return views[reportsView(await searchParams)];
}

export default async function ReportsPage({ searchParams }: ReportsProps) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const sp = await searchParams;
  const view = reportsView(sp);
  if (view === "archives") return <ReportArchives userId={session.user.id} search={sp}/>;
  if (view === "desk") return <ReportingDesk userId={session.user.id} search={sp}/>;
  const scheduled = sp.tab === "scheduled";
  const automation = sp.tab === "automation";
  const choosing = sp.task === "create";
  const library = !scheduled && !automation && !choosing;
  const selectedClient = typeof sp.client === "string" ? sp.client : "";
  const clientsQuery =
    automation || choosing || selectedClient || library
      ? prisma.client.findMany({
          where: { userId: session.user.id },
          orderBy: { accountName: "asc" },
          select: {
            id: true,
            accountName: true,
            reportSchedules: automation || choosing ? { select: { enabled: true } } : false,
            _count: automation || choosing ? {
              select: { reportSchedules: true, reports: {where:{status:"COMPLETE",platform:"META"}} },
            } : false,
          },
        })
      : [];
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const types = LIBRARY_REPORT_TYPES;
  const type = types.find(
    (t) => t === (sp.type === "DAY_BREAKDOWN" ? "DAILY" : sp.type),
  );
  const date = (raw: string | undefined, end = false) =>
    raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(raw))
      ? new Date(`${raw}T${end ? "23:59:59.999" : "00:00:00"}Z`)
      : undefined;
  const from = date(sp.from),
    to = date(sp.to, true);
  const source = LIBRARY_SOURCES.find(p=>p===sp.source);
  const period = typeof sp.period==="string" && libraryPeriodFilter(sp.period).length ? sp.period : undefined;
  const where = {
    ...(source ? {platform:source} : {}),
    ...(type
      ? {
          reportType:
            type === "DAILY"
              ? { in: ["DAILY", "DAY_BREAKDOWN"] as (typeof types)[number][] }
              : type,
        }
      : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: from } : {}),
            ...(to ? { lte: to } : {}),
          },
        }
      : {}),
    client: {
      userId: session.user.id,
      ...(selectedClient ? { id: selectedClient } : {}),
    },
    status: "COMPLETE" as const,
    AND: [...libraryPeriodFilter(period), { OR: [{ requiresApproval: false }, { approvedAt: { not: null } }] }],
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
  // Page by client, so a prolific client cannot push everyone else's latest report off the page.
  const [clients, grouped] = await Promise.all([
    clientsQuery,
    !library ? [] : prisma.report.groupBy({
      by: ["clientId"], where, _count: { _all: true }, _max: { createdAt: true },
      orderBy: [{ _max: { createdAt: "desc" } }, { clientId: "asc" }],
    }),
  ]);
  const activeClient = clients.find((c) => c.id === selectedClient);
  if (selectedClient && !activeClient) notFound();
  const total=grouped.reduce((sum,group)=>sum+group._count._all,0);
  const pages=Math.max(1,Math.ceil(grouped.length/PAGE_SIZE));
  const requested=typeof sp.page === "string" && /^\d+$/.test(sp.page)?Math.min(10000,Math.max(1,Number(sp.page))):1;
  const page=Math.min(requested,pages);
  const visibleClients=grouped.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);
  // Prisma can apply a nested take per parent in memory. Restrict the
  // database read to the newest eligible timestamp for each visible client.
  // Keep the original filters and the ID tie-breaker for simultaneous reports.
  const latestRows = !visibleClients.length ? [] : await prisma.client.findMany({
    where: { userId: session.user.id, id: { in: visibleClients.map(c => c.clientId) } },
    select: {
      id: true,
      reports: {
        where: {
          ...where,
          AND: [...where.AND, {
            OR: visibleClients.map(c => ({
              clientId: c.clientId,
              createdAt: c._max.createdAt ?? undefined,
            })),
          }],
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: LIBRARY_REPORT_SELECT,
      },
    },
  });
  const byClient = new Map(latestRows.map(row => [row.id, row.reports]));
  const reports = visibleClients.flatMap(c => byClient.get(c.clientId) ?? []);
  const reportCounts=Object.fromEntries(visibleClients.map(c=>[c.clientId,c._count._all]));
  const pageHref = (n: number) => {
    const params = new URLSearchParams({
      tab: "library",
      ...(q ? { q } : {}),
      ...(type ? { type } : {}),
      ...(source ? {source} : {}),
      ...(period ? {period} : {}),
      ...(from ? { from: sp.from } : {}),
      ...(to ? { to: sp.to } : {}),
      ...(selectedClient ? { client: selectedClient } : {}),
      ...(sp.resumeReport &&
      selectedClient &&
      /^[a-z0-9-]+$/i.test(sp.resumeReport)
        ? { resumeReport: sp.resumeReport }
        : {}),
      ...(n > 1 ? { page: String(n) } : {}),
    });
    return `/reports${params.size ? "?" + params.toString() : ""}`;
  };
  const returnHref = pageHref(page);
  if (automation && activeClient) redirect(automationHref(activeClient.id,activeClient.accountName));
  const button =
    "inline-flex min-h-11 items-center justify-center rounded-xl border border-dash-border px-4 py-2 text-sm font-medium hover:bg-dash-card focus-visible:outline-2 focus-visible:outline-dash-accent";
  return (
    <div className="nre-reports-page mx-auto max-w-5xl text-dash-ink">
      <ReportAreaNavigation
        current={
          automation ? "automation" : scheduled ? "scheduled" : "history"
        }
      />
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{views[view].title}</h1>
          <p className="mt-2 text-sm text-dash-ink-secondary">{views[view].description}</p>
        </div>
      </div>
      {sp.resumeReport &&
        selectedClient &&
        /^[a-z0-9-]+$/i.test(sp.resumeReport) && (
          <Link
            className="mb-4 inline-block text-sm font-semibold text-dash-accent"
            href={`/clients/${selectedClient}/reports/new?resumeReport=${encodeURIComponent(sp.resumeReport)}`}
          >
            ← Back to your report
          </Link>
        )}
      {selectedClient && !library && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <strong>{activeClient?.accountName}</strong>
          <Link
            className="text-sm text-dash-accent underline"
            href={automation ? "/reports?tab=automation" : "/reports?tab=library"}
          >
            All clients
          </Link>
        </div>
      )}
      {choosing ? (
        <>
          <Link
            href="/reports?tab=library"
            className="mb-4 inline-block text-sm text-dash-accent"
          >
            ← Back to report library
          </Link>
          <ReportClientChooser
            clients={clients.map((c) => ({
              ...c,
              activeSchedules:
                c.reportSchedules?.filter((s) => s.enabled).length ??
                c._count.reportSchedules,
              totalSchedules: c._count.reportSchedules,
              hasReports: (c._count.reports ?? 0) > 0,
            }))}
          />
        </>
      ) : automation ? (
        activeClient ? (
          <ScheduledReportsCard
            key={activeClient.id}
            clientId={activeClient.id}
            clientName={activeClient.accountName}
          />
        ) : (
          <ReportClientChooser
            automation
            clients={clients.map((c) => ({
              ...c,
              activeSchedules:
                c.reportSchedules?.filter((s) => s.enabled).length ??
                c._count.reportSchedules,
              totalSchedules: c._count.reportSchedules,
              hasReports: (c._count.reports ?? 0) > 0,
            }))}
          />
        )
      ) : scheduled ? (
        <ReportInbox
          key={`${selectedClient}:${sp.schedule??"all"}`}
          embedded
          initialView={
            INBOX_VIEWS.includes(sp.view as InboxView)
              ? (sp.view as InboxView)
              : "todo"
          }
          clientId={selectedClient || undefined}
          scheduleId={sp.schedule}
          initialQuery={q}
          initialPage={requested}
        />
      ) : (
        <>
          <Link className="mb-3 inline-flex min-h-11 items-center text-sm font-semibold text-dash-accent underline"
            href={selectedClient ? "/reports?tab=archives&client=" + encodeURIComponent(selectedClient) : "/reports?tab=archives"}>
            Manage saved and emailed versions
          </Link>
          <form
            className="nre-report-library-search mb-4 flex flex-wrap gap-2"
            method="get"
          >
            <input type="hidden" name="tab" value="library"/>
            <label className="text-xs">Client
              <select name="client" defaultValue={selectedClient} className="block min-h-11 max-w-full rounded-xl border border-dash-border bg-dash-bg px-3 text-sm">
                <option value="">All clients</option>
                {clients.map(client=><option key={client.id} value={client.id}>{client.accountName}</option>)}
              </select>
            </label>
            <label className="min-w-0 flex-1">
              <span className="sr-only">Search reports or clients</span>
              <input
                name="q"
                defaultValue={q}
                placeholder="Search by client or report name…"
                maxLength={100}
                className="min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-4 py-2 text-sm"
              />
            </label>
            <label className="text-xs">Source
              <select name="source" defaultValue={source??""} className="block min-h-11 rounded-xl border border-dash-border bg-dash-bg px-3 text-sm">
                <option value="">All sources</option>
                {LIBRARY_SOURCES.map(key=><option key={key} value={key}>{sourceNames[key]}</option>)}
              </select>
            </label>
            <label className="text-xs">Period ending in
              <input type="month" name="period" defaultValue={period??""} className="block min-h-11 rounded-xl border border-dash-border bg-dash-bg px-3 text-sm"/>
            </label>
            <label className="text-xs">
              Report type
              <select
                name="type"
                defaultValue={type ?? ""}
                className="block min-h-11 rounded-xl border border-dash-border bg-dash-bg px-3 text-sm"
              >
                <option value="">All types</option>
                {types
                  .filter((t) => t !== "DAY_BREAKDOWN")
                  .map((t) => (
                    <option key={t} value={t}>
                      {(
                        {
                          WEBSITE: "Website & search",
                          QUARTER: "Quarterly",
                          YTD: "Year to date",
                          HISTORICAL: "Multi-month",
                        } as Record<string, string>
                      )[t] ??
                        t.charAt(0) +
                          t.slice(1).replaceAll("_", " ").toLowerCase()}
                    </option>
                  ))}
              </select>
            </label>
            <ClientDateInput
              key={`from-${sp.from ?? ""}`}
              name="from"
              label="Generated from"
              defaultValue={from ? sp.from : ""}
            />
            <ClientDateInput
              key={`to-${sp.to ?? ""}`}
              name="to"
              label="Generated to"
              defaultValue={to ? sp.to : ""}
            />
            <button className={button} type="submit">
              Search
            </button>
            {(q || type || from || to || period || source) && (
              <Link
                href={
                  selectedClient
                    ? `/reports?tab=library&client=${encodeURIComponent(selectedClient)}`
                    : "/reports?tab=library"
                }
                className={button}
              >
                Clear
              </Link>
            )}
          </form>
          <div className="nre-library-results-heading">
            <div>
              <h2 className="font-semibold">
                {selectedClient
                  ? "Client report library"
                  : "All completed reports"}
              </h2>
              <p className="mt-1 text-sm text-dash-ink-secondary">
                {total
                  ? `${total} report${total===1?"":"s"} across ${grouped.length} client${grouped.length===1?"":"s"}`
                  : "0 reports"}{" "}
                · {period || from || to ? "selected dates" : "all dates"} · grouped by
                client
              </p>
            </div>
            <div className="text-xs text-dash-ink-secondary">
              {pages > 1 && (
                <nav
                  aria-label="Browse client pages"
                  className="mt-2 flex flex-wrap items-center gap-3"
                >
                  {page > 1 && (
                    <Link
                      href={pageHref(page - 1)}
                      className="font-semibold text-dash-accent"
                    >
                      ← Previous clients
                    </Link>
                  )}
                  <span>
                    Page {page} of {pages}
                  </span>
                  {page < pages && (
                    <Link
                      href={pageHref(page + 1)}
                      className="font-semibold text-dash-accent"
                    >
                      More clients →
                    </Link>
                  )}
                </nav>
              )}
            </div>
          </div>
          {reports.length ? (
            <ReportLibraryGroups reports={reports} back={returnHref} counts={reportCounts} filters={{q:q||undefined,type,period,source,from:from?sp.from:undefined,to:to?sp.to:undefined}} />
          ) : (
            <div className="rounded-xl border border-dash-border bg-dash-card p-6 text-sm">
              <p>
                {q || type || from || to || source || period || selectedClient
                  ? "No reports match these filters."
                  : "No reports generated yet."}
              </p>
              <Link
                href="/reports?task=create"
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
