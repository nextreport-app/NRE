import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ClientsPage from "@/app/(dashboard)/clients/page";
import { encryptMetaToken } from "@/lib/meta-token-storage";
import type { ComponentProps } from "react";
import type { ClientList } from "../client-list";

const m = vi.hoisted(() => ({
  user: vi.fn(), clients: vi.fn(), connections: vi.fn(),
  cards: null as unknown,
}));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "owner" } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: m.user }, client: { findMany: m.clients }, clientProviderConnection: { findMany: m.connections } } }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw Error(url); } }));
vi.mock("../client-list", () => ({ ClientList: ({ clients }: ComponentProps<typeof ClientList>) => { m.cards = clients; return <div>Client cards</div>; } }));
vi.mock("../clients-page-chrome", () => ({ ClientsPageHeader: () => null, ClientsPageSupportLine: () => null }));
vi.mock("../clients-getting-started", () => ({ ClientsGettingStarted: () => null }));
vi.mock("../first-report-guide", () => ({ FirstReportGuide: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("AUTH_SECRET", "batch-client-test-key-at-least-32-characters");
  m.user.mockResolvedValue({ emailVerified: new Date(), onboardingDismissedAt: new Date(), metaAdsEnabled: false, ga4Enabled: true, ga4RefreshToken: "agency-private-token" });
  m.cards = null;
});

it("renders a large client list from one owned-client query without per-client lookups or exposing credentials", async () => {
  m.clients.mockResolvedValue(Array.from({ length: 100 }, (_, index) => ({
    id: `client-${index}`, userId: "owner", accountName: `Client ${index}`, currency: "USD", timezone: "UTC",
    hasProviderConnections: true, ga4PropertyId: "123", gscSiteUrl: null, metaAdAccountId: null,
    lastReportSentAt: null, reportReminder: null, previousMonthDataUrl: null, previousMonthDataUpdatedAt: null,
    reports: [], reportSchedules: [], reportingRoutines: [],
    providerConnections: [{ id: `connection-${index}`, clientId: `client-${index}`, provider: "ga4", sharedMetaProfileId: null, sharedMetaProfile: null,
      credentials: index % 2 ? "damaged" : encryptMetaToken(JSON.stringify({ ga4Enabled: true, ga4RefreshToken: "client-private-token" })) }],
  })));
  const html = renderToStaticMarkup(await ClientsPage({ searchParams: Promise.resolve({}) }));
  const cards = m.cards as ComponentProps<typeof ClientList>["clients"];
  expect(cards).toHaveLength(100);
  expect(cards[0].ga4Connection).toBe("connected");
  expect(cards[1].ga4Connection).toBe("reconnect");
  expect(m.clients).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ where: { userId: "owner" }, select: expect.objectContaining({ providerConnections: { include: { sharedMetaProfile: true } } }) }));
  expect(m.connections).not.toHaveBeenCalled();
  const browserContent = html + JSON.stringify(cards);
  for (const secret of ["agency-private-token", "client-private-token", "credentials", "RefreshToken"]) expect(browserContent).not.toContain(secret);
});
