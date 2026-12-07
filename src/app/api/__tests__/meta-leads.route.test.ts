import { beforeEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  user: "owner",
  find: vi.fn(),
  owner: vi.fn(),
  enabled: vi.fn(),
  limit: vi.fn(),
  refresh: vi.fn(),
  permissions: vi.fn(),
  campaigns: vi.fn(),
  scope: vi.fn(),
  forms: vi.fn(),
  source: vi.fn(),
  page: vi.fn(),
  export: vi.fn(),
  validate: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  auth: async () => (m.user ? { user: { id: m.user } } : null),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { client: { findFirst: m.find } } }));
vi.mock("@/lib/client-provider-connections", () => ({
  resolveClientUser: m.owner,
  updateResolvedProviderUser: m.update,
}));
vi.mock("@/lib/meta-token-storage", () => ({
  decryptMetaToken: (x: string) => x,
  encryptMetaToken: (x: string) => x,
}));
vi.mock("@/lib/meta-api", () => ({ ensureFreshMetaAccessToken: m.refresh }));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: m.limit }));
vi.mock("@/lib/subscription", () => ({
  getSubscriptionStatus: () => ({ isBlocked: false }),
}));
vi.mock("@/lib/meta-leads/config", async (original) => ({
  ...(await original<typeof import("@/lib/meta-leads/config")>()),
  leadsEnabled: m.enabled,
}));
vi.mock("@/lib/meta-leads/graph", () => ({
  requireLeadPermissions: m.permissions,
  leadCampaigns: m.campaigns,
  leadScope: m.scope,
  leadForms: m.forms,
  leadSource: m.source,
  leadPage: m.page,
  exportLeads: m.export,
}));
vi.mock("@/lib/meta-leads/model", async (original) => ({
  ...(await original<typeof import("@/lib/meta-leads/model")>()),
  validateLeadRange: m.validate,
}));
import { GET, POST } from "../clients/[id]/meta-leads/route";
import { ServiceError } from "@/lib/service-error";
const ctx = { params: Promise.resolve({ id: "client" }) },
  range = { start: "2026-11-15", end: "2026-11-15" },
  base = {
    action: "leads",
    accountId: "1",
    campaignId: "10",
    pageId: "30",
    formId: "40",
    range,
  };
const req = (body: unknown = base) =>
  new Request("https://test/api/clients/client/meta-leads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const contact = {
  id: "60",
  createdTime: "2026-11-15T12:00:00.000Z",
  adId: "20",
  adName: "Ad",
  campaignId: "10",
  campaignName: "A",
  formId: "40",
  answers: { email: ["example@example.test"] },
};
beforeEach(() => {
  vi.clearAllMocks();
  m.user = "owner";
  m.find.mockResolvedValue({
    id: "client",
    userId: "owner",
    metaAdAccountId: "act_1",
    user: { id: "owner" },
  });
  m.owner.mockResolvedValue({
    emailVerified: new Date(),
    metaAdsEnabled: true,
    metaAccessToken: "USER_TOKEN",
    metaTokenExpiresAt: null,
  });
  m.enabled.mockReturnValue(true);
  m.limit.mockResolvedValue(null);
  m.refresh.mockResolvedValue({ accessToken: "USER_TOKEN", refreshed: false });
  m.permissions.mockResolvedValue(undefined);
  m.campaigns.mockResolvedValue([{ id: "10", name: "A" }]);
  m.scope.mockResolvedValue({ campaign: { id: "10", name: "A" } });
  m.forms.mockResolvedValue([
    { id: "40", pageId: "30", name: "F", pageName: "P", status: "ACTIVE" },
  ]);
  m.source.mockResolvedValue({ token: "PAGE_TOKEN" });
  m.page.mockResolvedValue({ leads: [contact], after: null, filtered: false });
  m.export.mockResolvedValue([contact]);
  m.validate.mockReturnValue(range);
});
it("requires login for readiness, viewing and exports", async () => {
  m.user = "";
  expect((await GET(req(), ctx)).status).toBe(401);
  expect((await POST(req(), ctx)).status).toBe(401);
  expect((await POST(req({ ...base, action: "export" }), ctx)).status).toBe(
    401,
  );
  expect(m.find).not.toHaveBeenCalled();
});
it("checks current client ownership before reading configuration or providers", async () => {
  m.find.mockResolvedValue(null);
  expect((await GET(req(), ctx)).status).toBe(404);
  expect((await POST(req(), ctx)).status).toBe(404);
  expect(m.find.mock.calls[0][0].where).toEqual({
    id: "client",
    userId: "owner",
  });
  expect(m.refresh).not.toHaveBeenCalled();
});
it("rejects stale linked account selections before provider calls", async () => {
  expect((await POST(req({ ...base, accountId: "2" }), ctx)).status).toBe(409);
  expect(m.refresh).not.toHaveBeenCalled();
});
it("keeps the feature disabled without changing existing reporting connections", async () => {
  m.enabled.mockReturnValue(false);
  expect(await (await GET(req(), ctx)).json()).toEqual({ enabled: false });
  expect((await POST(req(), ctx)).status).toBe(503);
  expect(m.owner).not.toHaveBeenCalled();
});
it("requires same-origin JSON writes and fixed identifiers", async () => {
  const cross = new Request("https://test/api", {
    method: "POST",
    headers: {
      Origin: "https://foreign.test",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(base),
  });
  expect((await POST(cross, ctx)).status).toBe(403);
  expect(
    (await POST(req({ ...base, formId: "https://evil.test" }), ctx)).status,
  ).toBe(400);
  expect(m.refresh).not.toHaveBeenCalled();
});
it("rate-limits browse and exports separately and does not retrieve contacts when denied", async () => {
  m.limit.mockResolvedValue(new Response("{}", { status: 429 }));
  expect((await POST(req(), ctx)).status).toBe(429);
  expect(m.limit.mock.calls[0][0]).toBe("meta-leads-browse");
  expect((await POST(req({ ...base, action: "export" }), ctx)).status).toBe(
    429,
  );
  expect(m.limit.mock.calls[1][0]).toBe("meta-leads-export");
  expect(m.page).not.toHaveBeenCalled();
});
it("checks actual permissions and Page/form/campaign membership before showing contacts", async () => {
  m.permissions.mockRejectedValue(
    new ServiceError("Lead permission missing", 403),
  );
  const r = await POST(req(), ctx);
  expect(r.status).toBe(403);
  expect(await r.text()).not.toContain("example@example.test");
  expect(m.scope).not.toHaveBeenCalled();
  m.permissions.mockResolvedValue(undefined);
  m.source.mockRejectedValue(new ServiceError("Unrelated form", 404));
  expect((await POST(req(), ctx)).status).toBe(404);
  expect(m.page).not.toHaveBeenCalled();
});
it("uses the client-resolved connection and refreshes only its token", async () => {
  m.refresh.mockResolvedValue({
    accessToken: "FRESH",
    refreshed: true,
    tokenExpiresAt: new Date(),
  });
  const r = await POST(req(), ctx);
  expect(r.status).toBe(200);
  expect(m.owner.mock.calls[0][1]).toMatchObject({ id: "client" });
  expect(m.update.mock.calls[0][0]).toMatchObject({
    where: { id: "owner" },
    data: { metaAccessToken: "FRESH" },
  });
  expect(m.scope.mock.calls[0].slice(0, 3)).toEqual(["1", "10", "FRESH"]);
  expect(m.page.mock.calls[0][2]).toBe("PAGE_TOKEN");
  expect(JSON.stringify(await r.json())).not.toContain("TOKEN");
});
it("returns private, non-cacheable contacts only after an explicit load", async () => {
  const r = await POST(req(), ctx);
  expect(r.headers.get("Cache-Control")).toContain("no-store");
  expect(r.headers.get("Pragma")).toBe("no-cache");
  expect((await r.json()).leads).toHaveLength(1);
});
it("loads non-contact metadata without fetching leads", async () => {
  expect(
    (await POST(req({ action: "campaigns", accountId: "1" }), ctx)).status,
  ).toBe(200);
  expect(
    (
      await POST(
        req({ action: "forms", accountId: "1", campaignId: "10" }),
        ctx,
      )
    ).status,
  ).toBe(200);
  expect(m.source).not.toHaveBeenCalled();
  expect(m.page).not.toHaveBeenCalled();
  expect(m.export).not.toHaveBeenCalled();
});
it("exports the whole verified selection as a no-store attachment, not a cached snapshot", async () => {
  const r = await POST(req({ ...base, action: "export" }), ctx);
  expect(r.status).toBe(200);
  expect(r.headers.get("Content-Type")).toContain("text/csv");
  expect(r.headers.get("Content-Disposition")).toContain(
    "nextreport-leads-10-2026-11-15-2026-11-15.csv",
  );
  expect(r.headers.get("X-Lead-Count")).toBe("1");
  expect(r.headers.get("Cache-Control")).toContain("no-store");
  expect(await r.text()).toContain("example@example.test");
  expect(m.export.mock.calls[0][2]).toBe("PAGE_TOKEN");
  expect(m.page).not.toHaveBeenCalled();
});
it("does not return a partial export after provider or size failures", async () => {
  m.export.mockRejectedValue(
    new ServiceError(
      "Narrow the date range; no partial file was downloaded.",
      422,
    ),
  );
  const r = await POST(req({ ...base, action: "export" }), ctx);
  expect(r.status).toBe(422);
  expect(r.headers.get("Content-Disposition")).toBeNull();
  expect(await r.text()).not.toContain("example@example.test");
});
it("rejects old/future dates before making Graph lead requests", async () => {
  m.validate.mockImplementation(() => {
    throw Error("Choose recent dates");
  });
  expect((await POST(req(), ctx)).status).toBe(400);
  expect(m.refresh).not.toHaveBeenCalled();
});

it("returns actionable missing scopes without loading campaigns or forms", async () => {
  const { MissingLeadPermissionsError } =
    await import("@/lib/meta-leads/access");
  m.permissions.mockRejectedValue(
    new MissingLeadPermissionsError(["leads_retrieval"]),
  );
  const response = await POST(
    req({ action: "forms", accountId: "1", campaignId: "10" }),
    ctx,
  );
  expect(response.status).toBe(403);
  const body = await response.json();
  expect(body.code).toBe("META_LEAD_PERMISSIONS_MISSING");
  expect(body.missingPermissions).toEqual(["leads_retrieval"]);
  expect(body.error).toContain("Connect or renew lead access");
  expect(body.error).not.toContain("Page administrator");
  expect(m.scope).not.toHaveBeenCalled();
  expect(m.forms).not.toHaveBeenCalled();
  expect(response.headers.get("cache-control")).toContain("no-store");
});
