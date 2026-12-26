import { automationMatches } from "@/lib/reporting-automation/model";
import { AddMaintenanceTask } from "./add-maintenance-task";
import {
  dashboardWindow,
  matchesDashboardPeriod,
  matchingRoutineSchedules,
  routinePrepareHref,
  routineTypes,
} from "@/lib/reporting-desk/workflow";
import Link from "./intent-link";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { reminderView } from "@/lib/report-reminders/model";
import { localDate } from "@/lib/report-schedules/calendar";
import {
  DESK_BUCKETS,
  taskBucket,
  taskDueLabel,
  taskCadence,
  sourceLabel,
} from "@/lib/reporting-desk/model";
import { ReportAreaNavigation } from "./report-area-navigation";
import { ReportingRoutineEditor } from "./reporting-routine-editor";
import { ReportingTaskActions } from "./reporting-task-actions";
import { automationHref } from "@/lib/report-schedules/navigation";
import { notFound } from "next/navigation";
const button =
  "inline-flex min-h-10 items-center justify-center rounded border border-dash-border px-3 py-2 text-sm font-semibold";
const primaryRoutineName = "Report maintenance";
const titles = {
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  upcoming: "Later",
  paused: "Paused",
  unconfigured: "Not configured",
};
export async function ReportingDesk({
  userId,
  search,
}: {
  userId: string;
  search: { q?: string; view?: string; client?: string; page?: string; setup?: string };
}) {
  const now = new Date();
  const [reviewCount,clients] = await Promise.all([
    prisma.scheduledReportRun.count({where:{schedule:{client:{userId}},status:{in:["READY","APPROVED","FAILED","REVIEW"]}}}),
    prisma.client.findMany({
    where: { userId },
    select: {
      id: true,
      accountName: true,
      timezone: true,
      lastReportSentAt: true,
      reportReminder: true,
      reportingRoutines: { orderBy: { name: "asc" } },
      routineAutomationLinks: true,
    },
    orderBy: { accountName: "asc" },
  })]);
  if (search.client && !clients.some((c) => c.id === search.client)) notFound();
  const tasks = clients.flatMap((c) => [
    {
      ...c,
      taskId: `primary:${c.id}`,
      routineId: undefined as string | undefined,
      routineName: primaryRoutineName,
      reportReminder: c.reportReminder,
    },
    ...c.reportingRoutines.map((r) => ({
      ...c,
      taskId: r.id,
      routineId: r.id,
      routineName: r.name,
      reportReminder: { ...r, emailEnabled: false, lastCheckedAt: null },
    })),
  ]);
  const buckets = new Map(
    tasks.map((c) => [c.taskId, taskBucket(c.reportReminder, now)]),
  );
  const bucketFor = (c: (typeof tasks)[number]) => buckets.get(c.taskId)!;
  const q = typeof search.q === "string" ? search.q.trim().slice(0, 100) : "";
  const requestedView = search.view ?? "all";
  const view = ["all", "completed", ...DESK_BUCKETS].includes(requestedView)
    ? requestedView : "all";
  const scopedTasks = tasks.filter((c) =>
    (!search.client || c.id === search.client) &&
    (!q || `${c.accountName} ${c.routineName}`.toLowerCase().includes(q.toLowerCase())),
  );
  const counts = Object.fromEntries(DESK_BUCKETS.map((bucket) => [
    bucket, scopedTasks.filter((c) => bucketFor(c) === bucket).length,
  ]));
  const filtered = scopedTasks
    .filter((c) => bucketFor(c) !== "unconfigured" && (view === "all" ? bucketFor(c) !== "paused" : view === "completed" || bucketFor(c) === view))
    .sort(
      (a, b) =>
        DESK_BUCKETS.indexOf(bucketFor(a)) -
          DESK_BUCKETS.indexOf(bucketFor(b)) ||
        (a.reportReminder?.nextDueAt.getTime() ?? 0) -
          (b.reportReminder?.nextDueAt.getTime() ?? 0) ||
        a.accountName.localeCompare(b.accountName),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / 30)),
    page = Math.min(pages, Math.max(1, Math.floor(Number(search.page)) || 1));
  const visible = filtered.slice((page - 1) * 30, page * 30);
  const ids = [...new Set(visible.map((c) => c.id))];
  const [schedules, primaryHistory, extraHistory, readyReports] =
    await Promise.all([
      prisma.reportSchedule.findMany({
        where: { clientId: { in: ids }, client: { userId } },
        select: {
          id: true,
          nextRunAt: true,
          clientId: true,
          cadence: true,
          settingsJson: true,
          enabled: true,
          runs: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { status: true },
          },
        },
      }),
      prisma.reportReminderCompletion.findMany({
        where: {
          reminder: { client: { userId } },
          ...(search.client ? { clientId: search.client } : {}),
          ...(q && !primaryRoutineName.toLowerCase().includes(q.toLowerCase())
            ? {
                reminder: {
                  client: {
                    userId,
                    accountName: { contains: q, mode: "insensitive" },
                  },
                },
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 30,
        select: {
          id: true,
          clientId: true,
          source: true,
          sentAt: true,
          createdAt: true,
          undoneAt: true,
          completedCycleToken: true,
          reminder: {
            select: {
              timezone: true,
              cycleToken: true,
              lastCompletedAt: true,
              client: { select: { accountName: true } },
            },
          },
        },
      }),
      prisma.reportingRoutineCompletion.findMany({
        where: {
          routine: {
            client: { userId },
            ...(q
              ? {
                  OR: [
                    { name: { contains: q, mode: "insensitive" as const } },
                    {
                      client: {
                        accountName: {
                          contains: q,
                          mode: "insensitive" as const,
                        },
                      },
                    },
                  ],
                }
              : {}),
            ...(search.client ? { clientId: search.client } : {}),
          },
        },
        orderBy: { createdAt: "desc" },
        take: 30,
        include: {
          routine: {
            select: {
              id: true,
              name: true,
              clientId: true,
              timezone: true,
              cycleToken: true,
              lastCompletedAt: true,
              client: { select: { accountName: true } },
            },
          },
        },
      }),
      ids.length
        ? prisma.$queryRaw<
            {
              clientId: string;
              taskId: string;
              id: string;
              requiresApproval: boolean;
              weekStart: string | null;
              weekEnd: string | null;
            }[]
          >(Prisma.sql`
    WITH base_routines AS (
      SELECT 'primary:' || "clientId" AS "taskId", 'main:' || "clientId" AS "linkKey", "clientId", "reportPlatform", "reportType", "lastCompletedAt" FROM "ReportReminder"
      UNION ALL
      SELECT id AS "taskId", 'routine:' || id AS "linkKey", "clientId", "reportPlatform", "reportType", "lastCompletedAt" FROM "ReportingRoutine"
    )
    , routines AS (SELECT base.*,link."scheduleId" FROM base_routines base LEFT JOIN "ReportRoutineAutomation" link ON link."routineKey" = base."linkKey")
    SELECT c.id AS "clientId", routine."taskId", report.id, report."requiresApproval", report."weekStart", report."weekEnd"
    FROM "Client" c JOIN routines routine ON routine."clientId" = c.id
    CROSS JOIN LATERAL (
      SELECT r.id, r."requiresApproval", r."weekStart", r."weekEnd" FROM "Report" r
      WHERE r."clientId" = c.id AND r.status = 'COMPLETE'
        AND r.platform::text = routine."reportPlatform"
        AND (r."reportType"::text = routine."reportType" OR (routine."reportType" IN ('DAILY', 'DAY_BREAKDOWN') AND r."reportType"::text IN ('DAILY', 'DAY_BREAKDOWN')))
        AND (routine."lastCompletedAt" IS NULL OR r."createdAt" > routine."lastCompletedAt")
        AND r."emailsSent" = 0
        AND (routine."scheduleId" IS NULL OR EXISTS(SELECT 1 FROM "ScheduledReportRun" run WHERE run.id = r."scheduleRunId" AND run."scheduleId" = routine."scheduleId"))
      ORDER BY r."createdAt" DESC, r.id DESC LIMIT 1
    ) report
    WHERE c."userId" = ${userId} AND c.id IN (${Prisma.join(ids)})
  `)
        : Promise.resolve([]),
    ]);
  const history = [
    ...primaryHistory.map((e) => ({
      ...e,
      routineId: undefined as string | undefined,
      routineName: primaryRoutineName,
    })),
    ...extraHistory.map((e) => ({
      ...e,
      clientId: e.routine.clientId,
      routineId: e.routine.id,
      routineName: e.routine.name,
      reminder: e.routine,
    })),
  ]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 30);
  const href = (params: Record<string, string>) => {
    const p = new URLSearchParams({
      tab: "todo",
      ...(q ? { q } : {}),
      ...(search.client ? { client: search.client } : {}),
      ...params,
    });
    return `/reports?${p}`;
  };
  const returnHref = href({ view, ...(page > 1 ? { page: String(page) } : {}) });
  return (
    <div className="nre-reports-page nre-reporting-desk mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      <ReportAreaNavigation current="todo" reviewCount={reviewCount} />
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Report Desk</h1>
        <p className="mt-2 text-sm text-dash-ink-secondary">
          Track upcoming and overdue reports. After you send a report, mark it as sent to advance the due date.
        </p>
      </div>
      <AddMaintenanceTask key={search.setup === "1" ? search.client : "closed"} initialClientId={search.setup === "1" ? search.client : undefined} clients={clients.map(c => ({id:c.id, name:c.accountName, timezone:c.timezone ?? "UTC", initial:c.reportReminder ? reminderView(c.reportReminder) : null, lastSentAt:c.lastReportSentAt?.toISOString() ?? null}))} now={now.toISOString()} />
      <form className="mb-5 flex flex-wrap gap-2" role="search">
        <input type="hidden" name="tab" value="todo" />
        <input type="hidden" name="view" value={view} />
        {search.client && <input type="hidden" name="client" value={search.client} />}
        <label className="sr-only" htmlFor="desk-search">
          Search clients
        </label>
        <input
          id="desk-search"
          name="q"
          defaultValue={q}
          placeholder="Search clients or tasks"
          className="min-h-10 min-w-0 flex-1 rounded border border-dash-border bg-dash-card px-3"
        />
        <button className={button}>Search</button>
        {(q || search.client) && (
          <Link className={button} href="/reports">
            Clear
          </Link>
        )}
      </form>
      <nav
        aria-label="Reporting task filters"
        className="mb-6 flex flex-wrap gap-2"
      >
        {[
          ["all", `All tasks (${scopedTasks.filter(c => c.reportReminder?.enabled).length})`],
          ...DESK_BUCKETS.filter(b => b !== "unconfigured").map((b) => [b, `${titles[b]} (${counts[b]})`]),
          ["completed", "Completed"],
        ].map(([key, label]) => (
          <Link
            key={key}
            href={href({ view: key })}
            aria-current={view === key ? "page" : undefined}
            className={`${button} ${view === key ? "bg-blue-600 text-[#fff]" : "bg-dash-card"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      {view !== "completed" && (
        <>
          {DESK_BUCKETS.map((bucket) => {
            const rows = visible.filter((c) => bucketFor(c) === bucket);
            return rows.length ? (
              <section key={bucket} className="mb-7">
                <h2
                  className={`mb-3 text-lg font-semibold ${bucket === "overdue" ? "text-red-600 dark:text-red-300" : bucket === "today" ? "text-blue-600 dark:text-blue-300" : ""}`}
                >
                  {titles[bucket]}
                </h2>
                <div className="space-y-3">
                  {rows.map((client) => {
                    const r = client.reportReminder;
                    const link = client.routineAutomationLinks.find((l) =>
                      client.routineId
                        ? l.routineId === client.routineId
                        : l.primaryClientId === client.id,
                    );
                    const schedule = link
                      ? schedules.find((s) => s.id === link.scheduleId)
                      : undefined;
                    const validLink = !!(
                      r &&
                      schedule &&
                      automationMatches(client.id, r, schedule)
                    );
                    const candidates = r
                      ? matchingRoutineSchedules(client.id, r, schedules)
                      : [];
                    const window = r && dashboardWindow(r.reportPlatform,r,now);
                    const ready =
                      !link || validLink
                        ? readyReports.find(
                            (report) => report.taskId === client.taskId && matchesDashboardPeriod(window, report),
                          )
                        : undefined;
                    const draftHref = `/reports?${new URLSearchParams({ tab: "scheduled", client: client.id, ...(validLink && schedule ? { schedule: schedule.id } : {}) })}`;
                    const prepareHref = r
                      ? routinePrepareHref(
                          client.id,
                          r.reportPlatform,
                          r.reportType,
                          r, now,
                        )
                      : null;
                    const automatic = validLink && !!schedule?.enabled;
                    return (
                      <article
                        key={client.taskId}
                        className="nre-reporting-task rounded-xl border border-dash-border bg-dash-card p-4 sm:p-5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="min-w-0">
                            <h3 className="break-words text-lg font-semibold">
                              {client.accountName}
                            </h3>
                            <p className="mt-1 font-medium text-dash-ink-secondary">
                              {client.routineId ? client.routineName : "Report maintenance"}
                            </p>
                            {r ? (
                              <>
                                <p className="mt-1 text-sm">
                                  {sourceLabel(r.reportPlatform)} ·{" "}
                                  {(window && routineTypes(r.reportPlatform).find(
                                    (type) => type.value === r.reportType,
                                  )?.label) ?? r.reportType.toLowerCase().replaceAll("_", " ")}{" "}
                                  · {taskCadence(r)}
                                </p>
                                {window && <p className="mt-2 text-sm">{window.startIso} – {window.endIso} · {window.notice || (automatic ? "Review the draft before sending." : "Prepare from the dashboard. No automatic delivery.")}</p>}
                                <p
                                  className={`mt-2 font-semibold ${bucket === "overdue" ? "text-red-600 dark:text-red-300" : bucket === "today" ? "text-blue-600 dark:text-blue-300" : ""}`}
                                >
                                  {taskDueLabel(r, now)}
                                </p>
                                <p className="mt-1 text-xs text-dash-ink-secondary">
                                  {r.timezone} · {r.time} ·{" "}
                                  {r.lastCompletedAt
                                    ? `Last completed ${localDate(r.lastCompletedAt, r.timezone)}`
                                    : "No matching send recorded yet"}
                                </p>
                                <p className="mt-2 text-xs text-dash-ink-secondary">
                                  {link && !validLink
                                    ? "Linked automation needs review"
                                    : validLink && !schedule?.enabled
                                      ? "Automatic drafts paused"
                                      : automatic
                                        ? schedule?.runs[0]?.status === "FAILED"
                                          ? "Draft preparation needs attention"
                                          : [
                                                "PENDING",
                                                "PREPARING",
                                                "GENERATING",
                                              ].includes(
                                                schedule?.runs[0]?.status ?? "",
                                              )
                                            ? "Preparing automatic draft"
                                            : "Automatic drafts on · review before sending"
                                        : ready
                                          ? "Report ready to review"
                                          : candidates.length
                                            ? "Automation available"
                                            : "Generate when due"}
                                </p>
                              </>
                            ) : (
                              <p className="mt-2 text-sm text-dash-ink-secondary">
                                Choose a report and a first due date to start
                                tracking.
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-start gap-2">
                            {r?.enabled && (
                              <>
                                <Link
                                  className={`${button} bg-blue-600 text-[#fff]`}
                                  href={
                                    ready
                                      ? ready.requiresApproval
                                        ? draftHref
                                        : `/clients/${client.id}/reports/${ready.id}/view?back=${encodeURIComponent(returnHref)}`
                                      : automatic
                                        ? draftHref
                                        : prepareHref
                                          ? `${prepareHref}${client.routineId && r?.reportPlatform === "META" ? `&routineId=${encodeURIComponent(client.routineId)}` : ""}`
                                          : window ? `/reports?tab=todo&client=${client.id}&setup=1` : automationHref(
                                              client.id,
                                              client.accountName,
                                            )
                                  }
                                >
                                  {ready
                                    ? "Review report"
                                    : automatic
                                      ? "Review drafts"
                                      : prepareHref
                                        ? window ? "Open dashboard" : "Generate report"
                                        : "Manage task"}
                                </Link>
                                <ReportingTaskActions
                                  clientId={client.id}
                                  routineId={client.routineId}
                                  cycleToken={r.cycleToken}
                                  today={localDate(now, r.timezone)}
                                />
                              </>
                            )}
                            <Link
                              className={button}
                              href={`/reports?tab=library&client=${client.id}`}
                            >
                              Report library
                            </Link>
                          </div>
                        </div>
                        <ReportingRoutineEditor
                          namedRoutine={
                            client.routineId
                              ? {
                                  id: client.routineId,
                                  name: client.routineName,
                                }
                              : undefined
                          }
                          clientId={client.id}
                          timezone={client.timezone ?? "UTC"}
                          initial={r ? reminderView(r) : null}
                          lastSentAt={
                            client.lastReportSentAt?.toISOString() ?? null
                          }
                          now={now.toISOString()}
                          initiallyOpen={false}
                          automationUrl={automationHref(
                            client.id,
                            client.accountName,
                          )}
                        />
                      </article>
                    );
                  })}
                </div>
              </section>
            ) : null;
          })}
          {!visible.length && (
            <p className="rounded-xl border border-dash-border p-6">
              {clients.length
                ? "No report tasks in this view. Add a task to track a client’s next report."
                : "Add a client to set up your first report task."}{" "}
              <Link className="underline" href="/clients">
                My Clients
              </Link>
            </p>
          )}
          <div className="flex items-center gap-3">
            {page > 1 && (
              <Link
                className={button}
                href={href({ view, page: String(page - 1) })}
              >
                Previous
              </Link>
            )}
            <span className="text-sm">
              Page {page} of {pages}
            </span>
            {page < pages && (
              <Link
                className={button}
                href={href({ view, page: String(page + 1) })}
              >
                Next
              </Link>
            )}
          </div>
        </>
      )}
      {view === "completed" && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">
            Completed tasks
          </h2>
          <p className="mb-4 text-sm text-dash-ink-secondary">
            Latest 30 completions. Manual marks can be undone for 24 hours,
            unless the task has changed.
          </p>
          <div className="space-y-3">
            {history.map((event) => (
              <article
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dash-border bg-dash-card p-4"
              >
                <div>
                  <h3 className="font-semibold">
                    {event.reminder.client.accountName} · {event.routineName}
                  </h3>
                  <p className="text-sm text-dash-ink-secondary">
                    {localDate(event.sentAt, event.reminder.timezone)} ·{" "}
                    {event.source === "MANUAL"
                      ? "Marked as sent"
                      : "Email accepted"}
                    {event.undoneAt ? " · Undone" : ""}
                  </p>
                </div>
                {event.source === "MANUAL" &&
                  !event.undoneAt &&
                  now.getTime() - event.createdAt.getTime() < 86400000 &&
                  event.reminder.cycleToken === event.completedCycleToken &&
                  event.reminder.lastCompletedAt?.getTime() ===
                    event.sentAt.getTime() && (
                    <ReportingTaskActions
                      clientId={event.clientId}
                      routineId={event.routineId}
                      completionId={event.id}
                      today={localDate(now, event.reminder.timezone)}
                    />
                  )}
              </article>
            ))}
            {!history.length && <p>No completed sends recorded yet.</p>}
          </div>
        </section>
      )}
    </div>
  );
}
