import { beforeEach, it, expect, vi } from "vitest";
import { createHash } from "node:crypto";
import { website, search } from "./fixtures";
const m = vi.hoisted(() => ({
  client: vi.fn(),
  web: vi.fn(),
  search: vi.fn(),
  resolve: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    client: { findFirst: m.client },
    websiteDashboardSnapshot: { findMany: m.web },
    searchConsoleSnapshot: { findMany: m.search },
  },
}));
vi.mock("@/lib/client-provider-connections", () => ({
  resolveClientUser: m.resolve,
}));
import { performanceReportSnapshot } from "../snapshot";
const request = {
  source: "ga4" as const,
  start: "2026-12-01",
  end: "2026-12-07",
  checkedAt: website.checkedAt,
  sections: ["overview" as const],
};
beforeEach(() => {
  vi.clearAllMocks();
  m.client.mockResolvedValue({
    id: "client",
    userId: "owner",
    accountName: "Client",
    ga4PropertyId: "123",
    gscSiteUrl: search.siteUrl,
    user: { reportBrandingMode: "hidden" },
  });
  m.resolve.mockResolvedValue({
    ga4Enabled: true,
    ga4RefreshToken: "grant",
    gscEnabled: true,
    gscRefreshToken: "search-grant",
  });
  m.web.mockResolvedValue([
    { dataJson: JSON.stringify(website), leaseUntil: null, error: null },
  ]);
  m.search.mockResolvedValue([
    { dataJson: JSON.stringify(search), leaseUntil: null, error: null },
  ]);
});
it("scopes snapshots to owner, current property and provider grant", async () => {
  const { data } = await performanceReportSnapshot("owner", "client", request);
  expect(m.client).toHaveBeenCalledWith(
    expect.objectContaining({ where: { id: "client", userId: "owner" } }),
  );
  expect(m.web).toHaveBeenCalledWith({
    where: {
      clientId: "client",
      propertyId: "123",
      connectionKey: createHash("sha256").update("grant").digest("hex"),
    },
  });
  expect(data.reportBranding?.mode).toBe("hidden");
});
it("rejects another owner's client before reading snapshots", async () => {
  m.client.mockResolvedValue(null);
  await expect(
    performanceReportSnapshot("other", "client", request),
  ).rejects.toMatchObject({ status: 404 });
  expect(m.web).not.toHaveBeenCalled();
});
it.each([{ checkedAt: "2026-12-08T13:00:00.000Z" }, { end: "2026-12-06" }])(
  "rejects changed dates or a replacement snapshot %j",
  async (change) => {
    await expect(
      performanceReportSnapshot("owner", "client", { ...request, ...change }),
    ).rejects.toMatchObject({ status: 409 });
  },
);
it.each([
  { leaseUntil: new Date(Date.now() + 60000) },
  { error: "failed" },
  {
    dataJson: JSON.stringify({
      ...website,
      property: { ...website.property, propertyId: "other" },
    }),
  },
])("rejects incomplete, failed or mismatched snapshots", async (fields) => {
  m.web.mockResolvedValue([{ dataJson: JSON.stringify(website), ...fields }]);
  await expect(
    performanceReportSnapshot("owner", "client", request),
  ).rejects.toMatchObject({ status: 409 });
});
it("supports Search Console using its own snapshot and grant", async () => {
  const { data } = await performanceReportSnapshot("owner", "client", {
    ...request,
    source: "search-console",
  });
  expect(data.title).toBe("Search Performance");
  expect(m.web).not.toHaveBeenCalled();
});
it("rejects a disconnected source", async () => {
  m.resolve.mockResolvedValue({ ga4Enabled: false });
  await expect(
    performanceReportSnapshot("owner", "client", request),
  ).rejects.toMatchObject({ status: 409 });
});

it.each([30, 90])(
  "preserves %i-day custom periods through server snapshot validation",
  async (days) => {
    const end = "2026-12-07",
      shift = (n: number) =>
        new Date(Date.parse(end + "T12:00Z") + n * 86400000)
          .toISOString()
          .slice(0, 10),
      start = shift(1 - days);
    const custom = {
      ...website,
      days,
      rangeMode: "custom",
      currentPeriod: { startIso: start, endIso: end },
      previousPeriod: { startIso: shift(1 - days * 2), endIso: shift(-days) },
    };
    m.web.mockResolvedValue([{ dataJson: JSON.stringify(custom) }]);
    const { data } = await performanceReportSnapshot("owner", "client", {
      ...request,
      start,
      end,
    });
    expect(data.current).toEqual(custom.currentPeriod);
    expect(data.previous).toEqual(custom.previousPeriod);
  },
);
