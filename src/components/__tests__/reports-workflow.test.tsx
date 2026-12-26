import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({
  archives: vi.fn(),
  groups: vi.fn(),
  latestClients:vi.fn(),
  auth: vi.fn(),
  count: vi.fn(),
  reports: vi.fn(),
  client: vi.fn(),
  clients: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    client: { findUnique: m.client, findMany: (args:{select?:Record<string,unknown>})=>args.select?.reports?m.latestClients(args):m.clients(args) },
    reportArchive: { count: async () => 0, findMany: m.archives },
    report: { groupBy:m.groups, count: m.count, findMany: m.reports, findUnique: m.client },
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
import {ReportArchives} from "../report-archives";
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
  m.groups.mockImplementation(async()=>{
    const records=await m.reports.getMockImplementation()!() as typeof record[];
    const groups=new Map<string,{clientId:string;_count:{_all:number};_max:{createdAt:Date}}>();
    for(const row of records){const group=groups.get(row.client.id)??{clientId:row.client.id,_count:{_all:0},_max:{createdAt:row.createdAt}};group._count._all++;groups.set(row.client.id,group)}
    return [...groups.values()];
  });
  m.latestClients.mockImplementation(async(args)=>{
    const records=await m.reports.getMockImplementation()!() as typeof record[];
    const ids=new Set<string>(args.where.id.in);const groups=new Map<string,typeof record[]>();
    for(const row of records){if(ids.has(row.client.id)){const rows=groups.get(row.client.id)??[];rows.push(row);groups.set(row.client.id,rows)}}
    return [...groups].map(([id,rows])=>({id,reports:rows.sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime()||b.id.localeCompare(a.id)).slice(0,1)}));
  });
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
    expect(m.groups).toHaveBeenCalledWith(expect.objectContaining({by:["clientId"],where:expect.objectContaining({client:{userId:"owner"},OR:expect.any(Array)})}));
    expect(m.latestClients).toHaveBeenCalledWith(expect.objectContaining({where:{userId:"owner",id:{in:["client"]}},select:expect.objectContaining({reports:expect.objectContaining({take:1,orderBy:[{createdAt:"desc"},{id:"desc"}]})})}));
    expect(m.clients.mock.calls[0][0].select).toMatchObject({ reportSchedules: false, _count: false });
    expect(m.latestClients.mock.calls[0][0].select.reports.where).toMatchObject({
      client: { userId: "owner" }, status: "COMPLETE", OR: expect.any(Array),
      AND: expect.arrayContaining([{ OR: [{ clientId: "client", createdAt: record.createdAt }] }]),
    });
    expect(html).toContain("1 report across 1 client");
    expect(html).toContain("Report library");
    expect(html).toContain(
      "Find completed reports by client, report type or date.",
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
    expect(m.groups).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({client:{userId:"owner"},status:"COMPLETE"})}));
    expect(html).toContain("Other client");
    expect(html).toContain('id="reports-other-client"');
    expect(html).toContain('href="/clients/client/reports/monthly/new"');
    expect(html).toContain('href="/clients/other-client/reports/monthly/new"');
    expect(html).toContain('aria-label="Create unified monthly report for Other client"');
    expect(html).not.toContain("All client reports");
    expect(html).not.toContain("Report formats &amp; design");
    expect(html).not.toContain("Deleted and expired reports");
    expect(html).not.toContain('href="/reports?task=create"');
  });
  it("distinguishes empty source and period filters from an empty library", async () => {
    m.reports.mockResolvedValue([]);
    for (const filters of [{source:"UNIFIED"}, {period:"2026-10"}]) {
      const html = await renderPage({tab:"library", ...filters});
      expect(html).toContain("No reports match these filters.");
      expect(html).not.toContain("No reports generated yet.");
    }
    expect(await renderPage({tab:"library"})).toContain("No reports generated yet.");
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
    expect(m.groups).not.toHaveBeenCalled();
  });
  it("does not query reports for signed-out visitors", async () => {
    m.auth.mockResolvedValue(null);
    await expect(renderPage({tab:"library"})).rejects.toThrow("REDIRECT:/login");
    expect(m.count).not.toHaveBeenCalled();
  });
  it("offers client tasks from the client chooser with scoped destinations", () => {
    expect(clientCardActions("client").map((action) => action.href)).toEqual([
      "/performance/meta-ads?client=client",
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
  expect(m.groups).not.toHaveBeenCalled();
});
it("uses a focused client picker for one-off creation", async () => {
  const html = await renderPage({ task: "create" });
  expect(html).toContain("Choose a client");
  expect(html).toContain('href="/clients/client/reports/new"');
  expect(html).not.toContain("Manage schedules");
  expect(m.groups).not.toHaveBeenCalled();
});
it("filters older reports by owner, client, type and generated date", async () => {
  await renderPage({
    client: "client",
    type: "DAILY",
    from: "2026-01-01",
    to: "2026-11-30",
    page: "2",
  });
  expect(m.groups).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({client:{userId:"owner",id:"client"},reportType:{in:["DAILY","DAY_BREAKDOWN"]},createdAt:{gte:new Date("2026-01-01T00:00:00Z"),lte:new Date("2026-11-30T23:59:59.999Z")}})}));
});
it("rejects a different owner's client in Reports", async () => {
  await expect(
    renderPage({ tab: "automation", client: "other" }),
  ).rejects.toThrow("NOT_FOUND");
  expect(m.groups).not.toHaveBeenCalled();
});

it("groups separate generations for one client together without dropping either report", async () => {
  m.count.mockResolvedValue(2);
  m.reports.mockResolvedValue([
    record,
    { ...record, id: "second", createdAt: new Date("2026-11-19T12:00Z") },
  ]);
  const html = await renderPage({ q: "Express" });
  expect(html.match(/class="nre-report-client-group"/g)).toHaveLength(1);
  expect(html.match(/class="nre-report-library-card"/g)).toHaveLength(1);
  expect(html).toContain("2 reports · latest first");
  expect(html).toContain("Report history (1)");
  expect(html).toContain("2 reports across 1 client");
  expect(html).toContain("Nov 20");
  expect(html).not.toContain("Nov 19");
});
it("preserves a report-ready return link through pagination", async () => {
  const html = await renderPage({ client: "client", resumeReport: "report" });
  expect(html).toContain("/clients/client/reports/new?resumeReport=report");
  expect(html).not.toContain("resumeReport=report&amp;page=2");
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
 const html=await renderPage({tab:"library"});expect(html).toContain("Report history (1)");expect(html).toContain("Search Performance");expect(html).not.toContain("Edit browser report");expect(html).toContain("Download PPTX");
});

it("reaches retained email versions from the Library without enabling manual copies",async()=>{
  const html=await renderPage({tab:"library"});
  expect(html).not.toContain("Preserved copies");
  expect(html).toContain('name="client"');
  expect(html).not.toContain("All client reports");
  expect(html).toContain("Manage saved and emailed versions");
  m.archives.mockResolvedValue([]);
  const search = {tab:"archives", client:"client"};
  const page = await ReportsPage({searchParams:Promise.resolve(search)});
  expect(page.type).toBe(ReportArchives);
  expect(page.props).toMatchObject({userId:"owner",search});
  const versions = renderToStaticMarkup(await ReportArchives({userId:"owner",search}));
  expect(versions).toContain("Saved and emailed versions");
  expect(m.archives).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({client:{userId:"owner",id:"client"},expiresAt:{gt:expect.any(Date)}}),
  }));
});

it("pages by client and keeps one latest report per client on a bounded page",async()=>{
 m.reports.mockResolvedValue(Array.from({length:21},(_,i)=>({...record,id:`report-${i}`,client:{...record.client,id:`client-${String(i).padStart(2,"0")}`,accountName:`Business ${i}`}})));
 const html=await renderPage({tab:"library",page:"2"});
 expect(m.latestClients).toHaveBeenCalledWith(expect.objectContaining({where:{userId:"owner",id:{in:["client-20"]}},select:expect.objectContaining({reports:expect.objectContaining({take:1})})}));
 expect(html).toContain("21 reports across 21 clients");expect(html).toContain("Business 20");expect(html).toContain("Page 2 of 2");
});

it("lists Website & search and restricts the Library query to its shared type", async () => {
  const html = await renderPage({ tab: "library", type: "WEBSITE" });
  expect(html).toContain('value="WEBSITE" selected="">Website &amp; search</option>');
  expect(m.groups).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ reportType: "WEBSITE" }),
  }));
});
