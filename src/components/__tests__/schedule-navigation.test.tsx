import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { clientCardActions } from "../client-card-actions";
import { ClientList } from "../client-list";
import AutomationPage from "@/app/(dashboard)/reports/automation/[clientName]/page";
import ClientSchedulesPage from "@/app/(dashboard)/clients/[id]/schedules/page";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  findFirst: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: { client: { findFirst: mocks.findFirst } },
}));
vi.mock("next/navigation", () => ({
  redirect: (href: string) => {
    throw Error(`REDIRECT:${href}`);
  },
  notFound: () => {
    throw Error("NOT_FOUND");
  },
}));
vi.mock("../scheduled-reports-card", () => ({
  ScheduledReportsCard: ({ clientId }: { clientId: string }) => (
    <section data-client={clientId}>Schedule form</section>
  ),
}));
const client = {
  id: "client-1",
  accountName: "Example",
  currency: "USD" as const,
  timezone: "UTC",
  hasGa4Property: false,
  ga4PropertyName: null,
  hasPreviousMonthData: false,
  previousMonthDataUpdatedAt: null,
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "owner-1" } });
  mocks.findFirst.mockResolvedValue(client);
});
describe("Scheduling navigation and ownership", () => {
  it.each([false, true])(
    "client chooser exposes a direct schedule destination (schedule mode %s)",
    (scheduling) => {
      const html = renderToStaticMarkup(
        <ClientList
          clients={[client]}
          totalCount={1}
          scheduling={scheduling}
        />,
      );
      expect(html).toContain(
        scheduling
          ? `href="/reports/automation/Example?client=client-1"`
          : `href="/clients/example/reports/new"`,
      );
      expect(html).toContain('aria-label="Client settings for Example"');
      expect(html).toContain(
        'href="/reports/automation/Example?client=client-1"',
      );
      expect(html).toContain('href="/performance/meta-ads?client=example"');
      expect(clientCardActions(client.id).map((a) => a.href)).toContain(
        "/clients/client-1/schedules",
      );
    },
  );
  it("uses distinct canonical slugs for duplicate names and retains the automation ID", () => {
    const other = { ...client, id: "client-2", accountName: "Éxample" };
    const html = renderToStaticMarkup(<ClientList clients={[client, other]} totalCount={2} />);
    expect(html).toContain('href="/clients/example-client-1/reports/new"');
    expect(html).toContain('href="/performance/meta-ads?client=example-client-2"');
    expect(html).toContain('href="/reports/automation/%C3%89xample?client=client-2"');
  });
  it("redirects an owned legacy automation route into the named client workspace", async () => {
    await expect(
      ClientSchedulesPage({ params: Promise.resolve({ id: client.id }) }),
    ).rejects.toThrow("REDIRECT:/reports/automation/Example?client=client-1");
    expect(mocks.findFirst).toHaveBeenCalledWith({
      where: { id: client.id, userId: "owner-1" },
      select: { id: true, accountName: true },
    });
  });
  it("rejects an unauthenticated request without querying clients", async () => {
    mocks.auth.mockResolvedValue(null);
    await expect(
      ClientSchedulesPage({ params: Promise.resolve({ id: client.id }) }),
    ).rejects.toThrow("REDIRECT:/login");
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });
  it("does not expose another owner's or missing client", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await expect(
      ClientSchedulesPage({ params: Promise.resolve({ id: "other-client" }) }),
    ).rejects.toThrow("NOT_FOUND");
  });
});

it("renders one named, owner-scoped automation workspace without report-library navigation",async()=>{
 const result=await AutomationPage({params:Promise.resolve({clientName:"Example"}),searchParams:Promise.resolve({client:client.id})});
 const html=renderToStaticMarkup(result);
 expect(html).toContain('<header class="nre-automation-hero nre-keep-dark-surface">');
 expect(html).toContain("Example");expect(html).toContain("Schedule form");expect(html).toContain("Report library");expect(html).not.toContain("Create report");
 expect(mocks.findFirst).toHaveBeenCalledWith({where:{id:client.id,userId:"owner-1"},select:{id:true,accountName:true,reports:{where:{status:"COMPLETE",platform:"META"},take:1,select:{id:true}}}});
});
it("canonicalizes renamed clients without trusting the name to authorize access",async()=>{
 await expect(AutomationPage({params:Promise.resolve({clientName:"Old Name"}),searchParams:Promise.resolve({client:client.id})})).rejects.toThrow("REDIRECT:/reports/automation/Example?client=client-1");
 mocks.findFirst.mockResolvedValue(null);
 await expect(AutomationPage({params:Promise.resolve({clientName:"Example"}),searchParams:Promise.resolve({client:"foreign"})})).rejects.toThrow("NOT_FOUND");
});

it.each(["Audit browser client", "Health & Wellness / 100%", "Café 東京"])("does not loop on encoded automation names: %s", async (accountName) => {
  mocks.findFirst.mockResolvedValue({ ...client, accountName });
  const page = await AutomationPage({ params: Promise.resolve({ clientName: encodeURIComponent(accountName) }), searchParams: Promise.resolve({ client: client.id }) });
  expect(renderToStaticMarkup(page)).toContain("Schedule form");
});
