import { beforeEach, it, expect, vi } from "vitest";
import { config, fields } from "@/lib/crm-sync/__tests__/fixture";
const m = vi.hoisted(() => ({
  user: "owner",
  find: vi.fn(),
  source: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  connect: vi.fn(),
  sync: vi.fn(),
  refresh: vi.fn(),
  rate: vi.fn(),
  dto: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  auth: async () => (m.user ? { user: { id: m.user } } : null),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    client: { findFirst: m.find },
    crmSource: {
      findUnique: m.source,
      updateMany: m.update,
      deleteMany: m.remove,
    },
  },
}));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: m.rate }));
vi.mock("@/lib/crm-sync/service", () => ({
  connectCrm: m.connect,
  syncCrm: m.sync,
  refreshCrmFields: m.refresh,
  sourceDto: m.dto,
}));
import { GET, POST } from "../clients/[id]/crm/route";
const source = {
    id: "s",
    provider: "hubspot",
    version: 1,
    catalogJson: JSON.stringify(fields),
    credentials: "DO_NOT_SEND",
  },
  client = {
    id: "c",
    userId: "owner",
    currency: "USD",
    timezone: "UTC",
    metaAdAccountId: "act_1",
    crmSource: source,
  },
  ctx = { params: Promise.resolve({ id: "c" }) };
const req = (value: unknown) =>
  new Request("https://app.test/api/clients/c/crm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.user = "owner";
  m.find.mockResolvedValue(client);
  m.source.mockResolvedValue(source);
  m.dto.mockReturnValue({ id: "s", provider: "hubspot", version: 1 });
  m.rate.mockResolvedValue(null);
  m.update.mockResolvedValue({ count: 1 });
  m.remove.mockResolvedValue({ count: 1 });
  m.connect.mockResolvedValue({ id: "s", version: 2 });
  m.sync.mockResolvedValue({ id: "s", version: 1 });
});
it("requires authentication and ownership for reads, syncs and credential changes", async () => {
  m.user = "";
  expect((await GET(req({}), ctx)).status).toBe(401);
  expect((await POST(req({ action: "sync", version: 1 }), ctx)).status).toBe(
    401,
  );
  m.user = "other";
  m.find.mockResolvedValue(null);
  expect((await POST(req({ action: "sync", version: 1 }), ctx)).status).toBe(
    404,
  );
  expect(m.find.mock.calls[0][0].where).toEqual({ id: "c", userId: "other" });
  expect(m.sync).not.toHaveBeenCalled();
});
it("uses private no-store DTOs and never returns database credentials", async () => {
  const response = await GET(req({}), ctx);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(await response.text()).not.toContain("DO_NOT_SEND");
});
it("rejects foreign origins, unknown credential URLs and malformed bodies before provider actions", async () => {
  const foreign = new Request("https://app.test/api", {
    method: "POST",
    headers: {
      Origin: "https://foreign.test",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action: "sync", version: 1 }),
  });
  expect((await POST(foreign, ctx)).status).toBe(403);
  expect(
    (
      await POST(
        req({
          action: "connect",
          version: 1,
          credentials: {
            provider: "hubspot",
            token: "PRIVATE_TOKEN",
            url: "https://evil.test",
          },
        }),
        ctx,
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await POST(
        new Request("https://app.test/api", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "not json",
        }),
        ctx,
      )
    ).status,
  ).toBe(400);
  expect(m.connect).not.toHaveBeenCalled();
});
it("binds connection changes to the current owned client and expected version", async () => {
  expect(
    (
      await POST(
        req({
          action: "connect",
          version: 1,
          credentials: { provider: "hubspot", token: "PRIVATE_TOKEN" },
        }),
        ctx,
      )
    ).status,
  ).toBe(200);
  expect(m.connect.mock.calls[0]).toEqual([
    "c",
    "owner",
    { provider: "hubspot", token: "PRIVATE_TOKEN" },
    1,
  ]);
});
it("rejects stale versions before sync or disconnect and honors rate limits", async () => {
  expect((await POST(req({ action: "sync", version: 2 }), ctx)).status).toBe(
    409,
  );
  expect(m.sync).not.toHaveBeenCalled();
  m.rate.mockResolvedValue(new Response("{}", { status: 429 }));
  expect((await POST(req({ action: "sync", version: 1 }), ctx)).status).toBe(
    429,
  );
  expect(m.sync).not.toHaveBeenCalled();
});
it("validates provider/currency/property stages and uses a versioned lease-safe settings update", async () => {
  expect(
    (await POST(req({ action: "configure", version: 1, config }), ctx)).status,
  ).toBe(200);
  expect(m.update.mock.calls[0][0]).toMatchObject({
    where: { id: "s", version: 1, client: { userId: "owner" } },
    data: { version: { increment: 1 }, snapshotJson: null, autoSync: false },
  });
  expect(
    (
      await POST(
        req({
          action: "configure",
          version: 1,
          config: {
            ...config,
            mapping: { ...config.mapping, currency: "INR" },
          },
        }),
        ctx,
      )
    ).status,
  ).toBe(400);
});
it("does not overwrite source settings on a concurrent update or active sync", async () => {
  m.update.mockResolvedValue({ count: 0 });
  expect(
    (await POST(req({ action: "configure", version: 1, config }), ctx)).status,
  ).toBe(409);
});
it("disconnects only the current owner/version and does not modify a CRM record", async () => {
  expect(
    (await POST(req({ action: "disconnect", version: 1 }), ctx)).status,
  ).toBe(200);
  expect(m.remove.mock.calls[0][0]).toEqual({
    where: { id: "s", version: 1, client: { userId: "owner" } },
  });
  expect(m.connect).not.toHaveBeenCalled();
  expect(m.sync).not.toHaveBeenCalled();
});
