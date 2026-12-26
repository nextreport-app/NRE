import { beforeEach, it, expect, vi } from "vitest";
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    client: { findMany: vi.fn() },
    websiteDashboardSnapshot: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/website-dashboard/service", () => ({
  refreshWebsiteDashboard: vi.fn(),
  websiteConnectionKey: () => "key",
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { refreshWebsiteDashboard } from "@/lib/website-dashboard/service";
import { GET } from "../website-overview/route";
import { POST } from "../clients/[id]/website-overview/route";
const params = { params: Promise.resolve({ id: "website" }) };
const request = (days: unknown) =>
  new Request("http://localhost/api/clients/website/website-overview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ days }),
  });
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
  vi.mocked(prisma.user.findUnique).mockResolvedValue({
    ga4Enabled: true,
    ga4RefreshToken: "secret",
    ga4ConnectedEmail: "owner@example.com",
  } as never);
  vi.mocked(prisma.client.findMany).mockResolvedValue([
    { id: "website", accountName: "NextReport", providerConnections: [], ga4PropertyId: "552954256" },
  ] as never);
  vi.mocked(prisma.websiteDashboardSnapshot.findMany).mockResolvedValue([]);
});
it("requires login for cached data and refreshes", async () => {
  vi.mocked(auth).mockResolvedValue(null as never);
  expect(
    (await GET(new Request("http://localhost/api/website-overview"))).status,
  ).toBe(401);
  expect((await POST(request(7), params)).status).toBe(401);
  expect(refreshWebsiteDashboard).not.toHaveBeenCalled();
});
it("never calls a provider during cached overview load", async () => {
  const response = await GET(
    new Request("http://localhost/api/website-overview"),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(prisma.client.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: { userId: "owner" } }),
  );
  expect(refreshWebsiteDashboard).not.toHaveBeenCalled();
  expect(JSON.stringify(await response.json())).not.toContain("secret");
});
it("rejects another client's ID without exposing its cache", async () => {
  expect(
    (
      await GET(
        new Request("http://localhost/api/website-overview?clientId=express"),
      )
    ).status,
  ).toBe(404);
  expect(prisma.websiteDashboardSnapshot.findMany).not.toHaveBeenCalled();
});
it("hides cached data after disconnect", async () => {
  vi.mocked(prisma.user.findUnique).mockResolvedValue({
    ga4Enabled: false,
    ga4RefreshToken: null,
  } as never);
  const json = await (
    await GET(new Request("http://localhost/api/website-overview"))
  ).json();
  expect(json.connected).toBe(false);
  expect(json.snapshots).toEqual([]);
  expect(prisma.websiteDashboardSnapshot.findMany).not.toHaveBeenCalled();
});
it("rejects unsupported dates and delegates the owned-client refresh", async () => {
  expect((await POST(request(15), params)).status).toBe(400);
  vi.mocked(refreshWebsiteDashboard).mockResolvedValue({ cached: false });
  expect((await POST(request(30), params)).status).toBe(200);
  expect(refreshWebsiteDashboard).toHaveBeenCalledWith("website", "owner", 30);
});

it("validates and passes custom dates without accepting an arbitrary cache key", async () => {
  const customRange={startIso:"2026-11-01",endIso:"2026-11-10"};
  const customRequest=(range:unknown)=>new Request("http://localhost/api/clients/website/website-overview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({customRange:range})});
  expect((await POST(customRequest(customRange),params)).status).toBe(200);
  expect(refreshWebsiteDashboard).toHaveBeenCalledWith("website","owner",customRange);
  expect((await POST(customRequest({...customRange,startIso:"2026-02-30"}),params)).status).toBe(400);
  expect((await POST(request(0),params)).status).toBe(400);
});

it("opens the portfolio without implicitly selecting a linked client", async () => {
  const json = await (await GET(new Request("http://localhost/api/website-overview"))).json();
  expect(json.selectedClientId).toBeNull();
  expect(json.clients).toEqual([expect.objectContaining({id: "website", propertyId: "552954256"})]);
  expect(json.snapshots).toEqual([]);
  expect(prisma.websiteDashboardSnapshot.findMany).not.toHaveBeenCalled();
});
it("loads cached snapshots only for an explicitly selected owned client", async () => {
  const json = await (await GET(new Request("http://localhost/api/website-overview?clientId=website"))).json();
  expect(json.selectedClientId).toBe("website");
  expect(prisma.websiteDashboardSnapshot.findMany).toHaveBeenCalledWith(expect.objectContaining({where: {clientId: "website", propertyId: "552954256", connectionKey: "key"}}));
  expect(refreshWebsiteDashboard).not.toHaveBeenCalled();
});

it("batches only GA4 grants and keeps damaged or foreign connections out of the portfolio", async () => {
  vi.stubEnv("META_TOKEN_ENCRYPTION_KEY", "a".repeat(40));
  try {
    const { encryptMetaToken } = await import("@/lib/meta-token-storage");
    const credentials = encryptMetaToken(JSON.stringify({
      ga4RefreshToken: "other-grant",
      ga4ConnectedEmail: "private@example.com",
      ga4Enabled: true,
    }));
    vi.mocked(prisma.client.findMany).mockResolvedValue(
      Array.from({ length: 20 }, (_, i) => ({
        id: "website-" + i,
        userId: "owner",
        accountName: "A website",
        ga4PropertyId: i === 1 ? "2" : null,
        hasProviderConnections: true,
        providerConnections: [{
          clientId: i === 2 ? "other-client" : "website-" + i,
          provider: "ga4",
          credentials: i === 1 ? "damaged" : credentials,
        }],
      })) as never,
    );
    const response = await GET(new Request("https://example.org/api/website-overview"));
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await response.json();
    expect(body.clients).toHaveLength(20);
    expect(body.clients.map((c: {connected: boolean}) => c.connected).slice(0, 3))
      .toEqual([true, false, false]);
    expect(new Set(body.clients.map((c: {slug: string}) => c.slug)).size).toBe(20);
    expect(JSON.stringify(body)).not.toMatch(/private@|other-grant|damaged|secret|credentials|nre-meta-v1/);
    expect(prisma.client.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.client.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "owner" },
      select: expect.objectContaining({ providerConnections: { where: { provider: "ga4" } } }),
    }));
    expect(prisma.websiteDashboardSnapshot.findMany).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

it("scopes the first dashboard render to the chosen client and projects safe data", async () => {
  const { readWebsiteOverview } = await import("@/lib/website-dashboard/overview");
  vi.mocked(prisma.websiteDashboardSnapshot.findMany).mockResolvedValueOnce([{
    propertyId: "552954256", days: 30, dataJson: "bad-data", error: null,
    connectionKey: "private-key", lastAttemptAt: new Date(), leaseUntil: null,
  }] as never);
  const view = await readWebsiteOverview("owner", "website", { initialPage: true });
  expect(prisma.client.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { userId: "owner", id: "website" },
  }));
  const lookup = prisma.websiteDashboardSnapshot.findMany;
  const scope = { clientId: "website", propertyId: "552954256", connectionKey: "key" };
  expect(lookup).toHaveBeenNthCalledWith(1, expect.objectContaining({
    where: { ...scope, days: { in: [30, 7, 0] } }, orderBy: { days: "desc" }, take: 1,
  }));
  expect(lookup).toHaveBeenNthCalledWith(2, expect.objectContaining({
    where: { ...scope, days: { in: [7, 0] } },
  }));
  expect(view?.snapshots[0]).toMatchObject({ data: null, fresh: false, refreshing: false });
  expect(JSON.stringify(view)).not.toMatch(/bad-data|private-key|connectionKey|secret|RefreshToken/);
  expect(refreshWebsiteDashboard).not.toHaveBeenCalled();
});

it("never loads saved data for another owner's client", async () => {
  const response = await GET(new Request("https://example.org/api/website-overview?clientId=foreign"));
  expect(response.status).toBe(404);
  expect(prisma.websiteDashboardSnapshot.findMany).not.toHaveBeenCalled();
});

it.each([30, 7])("uses one valid %i-day snapshot without fetching other windows", async (days) => {
  const { readWebsiteOverview } = await import("@/lib/website-dashboard/overview");
  const { WEBSITE_METRICS, websitePeriods } = await import("@/lib/website-dashboard/model");
  const now = new Date("2026-08-22T12:00:00Z");
  const metrics = Object.fromEntries(WEBSITE_METRICS.map((key) => [key, null]));
  const propertyId = "552954256";
  const dataJson = JSON.stringify({
    version: 1, days,
    property: { propertyId, displayName: "Example", timezone: "Asia/Kolkata", currency: "INR" },
    checkedAt: now.toISOString(), ...websitePeriods(days, "Asia/Kolkata", now),
    current: metrics, previous: metrics, channels: [], pages: [], trend: [], warnings: [], empty: true,
  });
  vi.mocked(prisma.websiteDashboardSnapshot.findMany).mockResolvedValueOnce([{
    propertyId, days, dataJson, error: null, lastAttemptAt: null, leaseUntil: null,
  }] as never);
  const view = await readWebsiteOverview("owner", "website", { initialPage: true });
  expect(view?.snapshots).toHaveLength(1);
  expect(view?.snapshots[0].data?.property.timezone).toBe("Asia/Kolkata");
  expect(view?.snapshots[0].days).toBe(days);
  expect(prisma.websiteDashboardSnapshot.findMany).toHaveBeenCalledTimes(1);
  expect(refreshWebsiteDashboard).not.toHaveBeenCalled();
});
