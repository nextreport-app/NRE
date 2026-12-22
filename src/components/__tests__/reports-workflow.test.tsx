import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  count: vi.fn(),
  reports: vi.fn(),
  client: vi.fn(),
  clients: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    client: { findUnique: m.client, findMany: m.clients },
    report: { count: m.count, findMany: m.reports, findUnique: m.client },
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (href: string) => {
    throw Error(`REDIRECT:${href}`);
  },
  notFound: () => {
    throw Error("NOT_FOUND");
  },
}));
vi.mock("../report-inbox", () => ({
  ReportInbox: () => <section>Scheduled draft inbox</section>,
}));
vi.mock("../report-share-review", () => ({
  ReportShareReview: () => <section>Private report review</section>,
}));
import EditClientPage from "@/app/(dashboard)/clients/[id]/edit/page";
import ReportsPage from "@/app/(dashboard)/reports/page";
import ReportCopyPage from "@/app/(dashboard)/clients/[id]/reports/[reportId]/copy/page";
import { clientCardActions } from "../client-card-actions";
const record = {
  id: "report",
  status: "COMPLETE",
  displayName: "Weekly report",
  reportType: "WEEKLY",
  createdAt: new Date("2026-11-20T12:00Z"),
  requiresApproval: false,
  approvedAt: null,
  weekStart: null,
  weekEnd: null,
  filePath: "PRIVATE_STORAGE_PATH",
  shareToken: "browser-token",
  slidesUrl: null,
  client: {
    id: "client",
    accountName: "Express Text",
    timezone: "UTC",
    userId: "owner",
  },
  clientId: "client",
};
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.count.mockResolvedValue(21);
  m.clients.mockResolvedValue([
    {
      id: "client",
      accountName: "Express Text",
      _count: { reportSchedules: 1 },
    },
  ]);
  m.reports.mockResolvedValue([record]);
  m.client.mockResolvedValue({ ...record, summaryJson: null });
});
const renderPage = async (params = {}) =>
  renderToStaticMarkup(
    await ReportsPage({ searchParams: Promise.resolve(params) }),
  );
describe("Reports workflow and client navigation", () => {
  it("redirects legacy edit links to canonical settings only for the owner", async () => {
    const props = { params: Promise.resolve({ id: "client" }) };
    m.client.mockResolvedValue({ id: "client", userId: "owner" });
    await expect(EditClientPage(props)).rejects.toThrow(
      "REDIRECT:/clients/client#client-settings",
    );
    m.client.mockResolvedValue({ id: "client", userId: "other" });
    await expect(EditClientPage(props)).rejects.toThrow("NOT_FOUND");
  });
  it("shows one-off and scheduled report history with owner scoping and bounded pagination", async () => {
    const html = await renderPage({ page: "999999", q: "Express" });
    expect(m.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          client: { userId: "owner" },
          OR: expect.any(Array),
        }),
      }),
    );
    expect(m.reports).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 20,
        take: 20,
        where: expect.objectContaining({ client: { userId: "owner" } }),
      }),
    );
    expect(html).toContain("Showing 21–21 of 21 reports");
    expect(html).toContain("Report library");
    expect(html).toContain(
      "All completed reports, grouped by client.",
    );
    expect(html).toContain("Generated");
    expect(html).toContain('href="/r/browser-token"');
    expect(html).toContain('href="/reports"');
    expect(html).not.toContain("PRIVATE_STORAGE_PATH");
  });
  it("opens the main Reports view across clients without inheriting a previous client", async () => {
    m.reports.mockResolvedValue([
      record,
      {
        ...record,
        id: "report-other",
        client: {
          ...record.client,
          id: "other-client",
          accountName: "Other client",
        },
      },
    ]);
    const html = await renderPage({tab:"library"});
    expect(m.reports).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          client: { userId: "owner" },
          status: "COMPLETE",
        }),
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    );
    expect(html).toContain("Other client");
    expect(html).toContain('id="reports-other-client"');
    expect(html).toContain("All client reports");
    expect(html).not.toContain("Report formats &amp; design");
    expect(html).not.toContain("Deleted and expired reports");
    expect(html).not.toContain('href="/reports?task=create"');
  });
  it("keeps private scheduled drafts on the review/approval path", async () => {
    m.reports.mockResolvedValue([{ ...record, requiresApproval: true }]);
    const html = await renderPage({tab:"library"});
    expect(html).toContain("Awaiting approval");
    expect(html).toContain(
      'href="/clients/client/reports/report/view?back=%2Freports%3Ftab%3Dlibrary"',
    );
    expect(html).not.toContain("/r/");
    expect(html).not.toContain("/api/reports/report/download");
  });
  it("retains the scheduled inbox at its explicit tab without querying all report files", async () => {
    const html = await renderPage({ tab: "scheduled" });
    expect(html).toContain("Scheduled draft inbox");
    expect(m.count).not.toHaveBeenCalled();
    expect(m.reports).not.toHaveBeenCalled();
  });
  it("does not query reports for signed-out visitors", async () => {
    m.auth.mockResolvedValue(null);
    await expect(renderPage({tab:"library"})).rejects.toThrow("REDIRECT:/login");
    expect(m.count).not.toHaveBeenCalled();
  });
  it("offers client tasks from the client chooser with scoped destinations", () => {
    expect(clientCardActions("client").map((action) => action.href)).toEqual([
      "/performance/social?client=client",
      "/clients/client/schedules",
      "/clients/client",
    ]);
  });
  it("returns report review to the correct Reports tab and preserves ownership enforcement", async () => {
    const props = {
      params: Promise.resolve({ id: "client", reportId: "report" }),
      searchParams: Promise.resolve({ from: "scheduled" }),
    };
    m.client.mockResolvedValue({
      ...record,
      requiresApproval: true,
      summaryJson: null,
    });
    const html = renderToStaticMarkup(await ReportCopyPage(props));
    expect(html).toContain('href="/reports?tab=scheduled"');
    expect(html).toContain("This report is private.");
    expect(html).toContain("to confirm recipients and click Send.");
    m.client.mockResolvedValue({
      ...record,
      client: { ...record.client, userId: "someone-else" },
    });
    await expect(ReportCopyPage(props)).rejects.toThrow("NOT_FOUND");
  });
});

it("returns explicit editing to the same library search and page", async () => {
  const html = renderToStaticMarkup(
    await ReportCopyPage({
      params: Promise.resolve({ id: "client", reportId: "report" }),
      searchParams: Promise.resolve({
        from: "reports",
        back: "/reports?q=Express&page=2",
      }),
    }),
  );
  expect(html).toContain("Edit browser report");
  expect(html).toContain('href="/reports?q=Express&amp;page=2"');
  expect(html).toContain("Back to report library");
});

it("keeps automation selection inside Reports without unrelated client actions", async () => {
  const html = await renderPage({ tab: "automation" });
  expect(html).toContain("Report schedules by client");
  expect(html).toContain("Manage schedules");
  expect(html).not.toContain("View performance");
  expect(html).not.toContain("New Client");
  expect(html).not.toContain("/clients?task=schedule");
  expect(m.reports).not.toHaveBeenCalled();
});
it("uses a focused client picker for one-off creation", async () => {
  const html = await renderPage({ task: "create" });
  expect(html).toContain("Choose a client");
  expect(html).toContain('href="/clients/client/reports/new"');
  expect(html).not.toContain("Manage schedules");
  expect(m.reports).not.toHaveBeenCalled();
});
it("filters older reports by owner, client, type and generated date", async () => {
  await renderPage({
    client: "client",
    type: "DAILY",
    from: "2026-01-01",
    to: "2026-11-30",
    page: "2",
  });
  expect(m.reports).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        client: { userId: "owner", id: "client" },
        reportType: { in: ["DAILY", "DAY_BREAKDOWN"] },
        createdAt: {
          gte: new Date("2026-01-01T00:00:00Z"),
          lte: new Date("2026-11-30T23:59:59.999Z"),
        },
      }),
    }),
  );
});
it("rejects a different owner's client in Reports", async () => {
  await expect(
    renderPage({ tab: "automation", client: "other" }),
  ).rejects.toThrow("NOT_FOUND");
  expect(m.reports).not.toHaveBeenCalled();
});

it("groups separate generations for one client together without dropping either report", async () => {
  m.count.mockResolvedValue(2);
  m.reports.mockResolvedValue([
    record,
    { ...record, id: "second", createdAt: new Date("2026-11-19T12:00Z") },
  ]);
  const html = await renderPage({ q: "Express" });
  expect(html.match(/class="nre-report-client-group"/g)).toHaveLength(1);
  expect(html.match(/class="nre-report-library-card"/g)).toHaveLength(2);
  expect(html).toContain("2 reports on this page");
  expect(html).toContain("Showing 1–2 of 2 reports");
  expect(html).toContain("Nov 20");
  expect(html).toContain("Nov 19");
});
it("preserves a report-ready return link through pagination", async () => {
  const html = await renderPage({ client: "client", resumeReport: "report" });
  expect(html).toContain("/clients/client/reports/new?resumeReport=report");
  expect(html).toContain("resumeReport=report&amp;page=2");
});

it("distinguishes paused schedules from clients without a schedule", async () => {
  m.clients.mockResolvedValue([{id:"client",accountName:"Express Text",reportSchedules:[{enabled:false},{enabled:false}],_count:{reportSchedules:2}}]);
  const html = await renderPage({tab:"automation"});
  expect(html).toContain("2 paused schedules");
  expect(html).toContain("Manage schedules");
  expect(html).not.toContain("Set up schedule");
});

it("labels analytics and search exports distinctly without offering an ads editor",async()=>{
 m.reports.mockResolvedValue([{...record,reportType:"WEBSITE",platform:"GA4"},{...record,id:"search",reportType:"WEBSITE",platform:"SEARCH_CONSOLE"}]);
 const html=await renderPage({tab:"library"});expect(html).toContain("Website Analytics");expect(html).toContain("Search Performance");expect(html).not.toContain("Edit browser report");expect(html).toContain("Download PPTX");
});

it("keeps copy management out of navigation and redirects old archive entry points",async()=>{
 const html=await renderPage({tab:"library"});
 expect(html).not.toContain("Preserved copies");expect(html).toContain('name="client"');expect(html).toContain("All client reports");
 await expect(renderPage({tab:"archives",client:"client"})).rejects.toThrow("REDIRECT:/reports?tab=library&client=client");
});
