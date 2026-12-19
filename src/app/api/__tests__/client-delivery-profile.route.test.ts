import { beforeEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  get: vi.fn(),
  save: vi.fn(),
  limit: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/client-delivery-profile/service", () => ({
  getClientDeliveryProfile: m.get,
  saveClientDeliveryProfile: m.save,
}));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: m.limit }));
import { GET, POST } from "../clients/[id]/delivery-profile/route";
import { ServiceError } from "@/lib/service-error";
const params = { params: Promise.resolve({ id: "client" }) };
const req = (
  body: unknown = {
    expectedVersion: null,
    settings: { to: ["client@example.test"] },
  },
  origin?: string,
) =>
  new Request("https://nextreport.net/api/clients/client/delivery-profile", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(origin ? { origin } : {}),
    },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.limit.mockResolvedValue(null);
  m.get.mockResolvedValue(null);
  m.save.mockResolvedValue({
    version: "saved",
    settings: {
      to: ["client@example.test"],
      cc: [],
      bcc: [],
      message: "",
      attachPptx: true,
    },
  });
});
it("protects profile reads and writes with authentication, ownership and origin checks", async () => {
  m.auth.mockResolvedValue(null);
  expect((await GET(req(), params)).status).toBe(401);
  expect((await POST(req(), params)).status).toBe(401);
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  expect(
    (await POST(req(undefined, "https://foreign.test"), params)).status,
  ).toBe(403);
  expect(m.save).not.toHaveBeenCalled();
  m.get.mockRejectedValue(new ServiceError("Not found", 404));
  expect((await GET(req(), params)).status).toBe(404);
});
it("returns only private uncached defaults for the authenticated owner", async () => {
  const result = await GET(req(), params);
  expect(result.status).toBe(200);
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(await result.json()).toEqual({ profile: null });
  expect(m.get).toHaveBeenCalledWith("client", "owner");
});
it("validates and normalizes recipient groups and preserves conflict/rate-limit responses", async () => {
  const result = await POST(
    req({
      expectedVersion: null,
      settings: {
        to: [" Client@Example.test "],
        cc: ["client@example.test"],
        bcc: ["hidden@example.test"],
      },
    }),
    params,
  );
  expect(result.status).toBe(200);
  expect(m.save).toHaveBeenCalledWith(
    "client",
    "owner",
    expect.objectContaining({
      to: ["client@example.test"],
      cc: [],
      bcc: ["hidden@example.test"],
    }),
    null,
  );
  expect((await POST(req({ settings: { to: [] } }), params)).status).toBe(400);
  m.save.mockRejectedValue(new ServiceError("Reload before replacing", 409));
  expect((await POST(req(), params)).status).toBe(409);
  m.limit.mockResolvedValue(new Response("rate limited", { status: 429 }));
  expect((await POST(req(), params)).status).toBe(429);
});
