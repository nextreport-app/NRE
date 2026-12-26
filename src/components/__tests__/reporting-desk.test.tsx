import { beforeEach, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({
  clients: vi.fn(),
  schedules: vi.fn(),
  history: vi.fn(),
  extraHistory: vi.fn(),
  ready: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    scheduledReportRun: { count: vi.fn().mockResolvedValue(3) },
    client: { findMany: m.clients },
    reportSchedule: { findMany: m.schedules },
    reportReminderCompletion: { findMany: m.history },
    reportingRoutineCompletion: { findMany: m.extraHistory },
    $queryRaw: m.ready,
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  notFound: () => {
    throw Error("NOT_FOUND");
  },
}));
vi.mock("../reporting-task-actions", () => ({
  ReportingTaskActions: () => <button>Mark as sent</button>,
}));
vi.mock("../report-reminder-settings", () => ({
  ReportReminderSettings: () => <p>Routine editor</p>,
}));
import { ReportingDesk } from "../reporting-desk";
const now = new Date(),
  day = new Date(now);
day.setUTCDate(day.getUTCDate() - 1);
const routine = {
  enabled: true,
  reportPlatform: "META",
  reportType: "WEEKLY",
  cadence: "WEEKLY",
  intervalDays: 7,
  monthDay: 1,
  time: "09:00",
  timezone: "UTC",
  nextDueAt: day,
  cycleToken: "cycle",
  lastCompletedAt: null,
  leadDays: 0,
  emailEnabled: false,
};
beforeEach(() => {
  vi.clearAllMocks();
  m.clients.mockResolvedValue([
    {
      id: "client",
      accountName: "Test business",
      timezone: "UTC",
      lastReportSentAt: null,
      routineAutomationLinks:[],
      reportingRoutines: [],
      reportReminder: routine,
    },
    {
      id: "new",
      accountName: "No routine",
      timezone: "UTC",
      lastReportSentAt: null,
      routineAutomationLinks:[],
      reportingRoutines: [],
      reportReminder: null,
    },
  ]);
  m.schedules.mockResolvedValue([]);
  m.history.mockResolvedValue([]);
  m.extraHistory.mockResolvedValue([]);
  m.ready.mockResolvedValue([
    {
      clientId: "client",
      taskId: "primary:client",
      id: "ready-report",
      requiresApproval: false,
    },
  ]);
});
it("shows grouped client tasks with a matching ready report and separate library", async () => {
  const html = renderToStaticMarkup(
    await ReportingDesk({ userId: "owner", search: {} }),
  );
  // The dashboard layout supplies the page's main landmark.
  expect(html).not.toMatch(/<main\b|role="main"/);
  expect(html).toContain("Yesterday · Overdue");
  expect(html).toContain("Meta Ads · weekly · Every 7 days");
  expect(html).toContain("Review report");
  expect(html).toContain("Review drafts, 3 need attention");
  expect(html).toContain("ready-report/view");
  expect(html).toContain("Add report task");
  expect(html).not.toContain("No routine</h3>");
  expect(html).toContain("tab=library");
  expect(m.clients).toHaveBeenCalledWith(
    expect.objectContaining({ where: { userId: "owner" } }),
  );
  expect(m.ready.mock.calls[0][0].values).toContain("owner");
  expect(m.schedules.mock.calls[0][0].where.client).toEqual({
    userId: "owner",
  });
  expect(m.history.mock.calls[0][0].where.reminder.client).toEqual({
    userId: "owner",
  });
});
it.each([
  ["SEARCH_CONSOLE", "Search Console · Search performance"],
  ["GA4", "Google Analytics 4 · Website analytics"],
])("shows distinct source and format labels for a paused %s task", async (reportPlatform, label) => {
  m.clients.mockResolvedValue([
    {
      id: "client",
      accountName: "Test business",
      timezone: "UTC",
      lastReportSentAt: null,
      routineAutomationLinks: [],
      reportingRoutines: [],
      reportReminder: {
        ...routine,
        enabled: false,
        reportPlatform,
        reportType: "WEBSITE",
        cadence: "MONTHLY_FIXED",
        monthDay: 26,
      },
    },
  ]);
  const html = renderToStaticMarkup(
    await ReportingDesk({ userId: "owner", search: { view: "paused" } }),
  );
  expect(html).toContain(`${label} · Monthly · day 26`);
});
it("does not expose a foreign client or fetch its report details", async () => {
  await expect(
    ReportingDesk({ userId: "owner", search: { client: "foreign" } }),
  ).rejects.toThrow("NOT_FOUND");
  expect(m.ready).not.toHaveBeenCalled();
});
it("filters and bounds rendered tasks to 30 clients", async () => {
  m.clients.mockResolvedValue(
    Array.from({ length: 65 }, (_, i) => ({
      id: `c${i}`,
      accountName: `Business ${String(i).padStart(2, "0")}`,
      timezone: "UTC",
      lastReportSentAt: null,
      routineAutomationLinks:[],
      reportingRoutines: [],
      reportReminder: routine,
    })),
  );
  const html = renderToStaticMarkup(
    await ReportingDesk({ userId: "owner", search: { page: "2" } }),
  );
  expect(html).toContain("Page 2 of 3");
  expect(m.schedules.mock.calls[0][0].where.clientId.in).toHaveLength(30);
  const selected = renderToStaticMarkup(
    await ReportingDesk({ userId: "owner", search: { q: "Business 64" } }),
  );
  expect(selected).toContain("Business 64");
  expect(selected).not.toContain("Business 01</h3>");
});

it("groups each named routine independently and keeps its preparation target and history isolated", async () => {
  m.clients.mockResolvedValue([
    {
      id: "client",
      accountName: "One business",
      timezone: "UTC",
      lastReportSentAt: null,
      reportReminder: routine,
      routineAutomationLinks:[],
      reportingRoutines: [
        {
          ...routine,
          id: "monthly",
          name: "Monthly business review",
          clientId: "client",
          reportType: "MONTHLY",
          nextDueAt: new Date(Date.now() + 7 * 86400000),
        },
      ],
    },
  ]);
  m.ready.mockResolvedValue([]);
  const html = renderToStaticMarkup(
    await ReportingDesk({ userId: "owner", search: { view: "upcoming" } }),
  );
  expect(html).toContain("Monthly business review");
  expect(html).toContain("routineId=monthly");
  expect(html).toContain("All tasks (2)");
  expect(html).not.toContain("Report maintenance</p>");
  expect(m.extraHistory.mock.calls[0][0].where.routine.client).toEqual({
    userId: "owner",
  });
});

it("keeps searches within the selected client and status and scopes filter counts", async () => {
  const html = renderToStaticMarkup(await ReportingDesk({userId:"owner",search:{client:"client",view:"overdue",q:"Test"}}));
  expect(html).toContain('name="client" value="client"');
  expect(html).toContain('name="view" value="overdue"');
  expect(html).toContain('All tasks (1)');
  expect(html).not.toContain('Not configured (0)');
  expect(html).not.toContain('No routine</h3>');
  const returnUrl = new URLSearchParams({tab:"todo",q:"Test",client:"client",view:"overdue"}).toString();
  expect(html).toContain(`back=${encodeURIComponent(`/reports?${returnUrl}`)}`);
});
it("recovers an unknown status filter to the full queue", async () => {
  const html = renderToStaticMarkup(await ReportingDesk({userId:"owner",search:{view:"obsolete-filter"}}));
  expect(html).toContain('name="view" value="all"');
  expect(html).toContain('Test business');
});
it("separates tomorrow from later tasks in each task timezone", async () => {
  const tomorrow = new Date(); tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
  m.clients.mockResolvedValue([{id:"tomorrow",accountName:"Tomorrow client",timezone:"UTC",lastReportSentAt:null,routineAutomationLinks:[],reportingRoutines:[],reportReminder:{...routine,nextDueAt:tomorrow}}]);
  const html=renderToStaticMarkup(await ReportingDesk({userId:"owner",search:{view:"tomorrow"}}));
  expect(html).toContain("Tomorrow client");
  expect(html).toContain("Tomorrow (1)");
  expect(html).toContain("Later (0)");
});
it("does not list unconfigured or paused tasks in the active queue", async () => {
 m.clients.mockResolvedValue([{id:"paused",accountName:"Paused client",timezone:"UTC",lastReportSentAt:null,routineAutomationLinks:[],reportingRoutines:[],reportReminder:{...routine,enabled:false}}]);
 const html=renderToStaticMarkup(await ReportingDesk({userId:"owner",search:{}}));
 expect(html).not.toContain("Paused client</h3>");
 expect(html).toContain("No report tasks in this view");
 expect(html).toContain("Paused (1)");
});
