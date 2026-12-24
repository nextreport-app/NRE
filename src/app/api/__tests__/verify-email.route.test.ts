import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/auth/verify-email/route";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  consume: vi.fn(),
  limit: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/email-verification", () => ({ verifyEmailToken: mocks.consume }));
vi.mock("@/lib/usage-rate-limit", () => ({
  enforceRateLimit: mocks.limit,
  requestAddress: () => "local-test",
}));

const token = "f".repeat(64);
function verify(value: string) {
  return POST(new Request("http://localhost/api/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token: value, viewerId: "ignored" }),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
});

it.each(["matching", "different", "signed-out"])("reports only the %s relationship, without signing in", async (session) => {
  const viewer = session === "signed-out" ? null : { user: { id: "current" } };
  mocks.auth.mockResolvedValue(viewer);
  mocks.consume.mockResolvedValue(session);
  const response = await verify(token);
  expect(mocks.consume).toHaveBeenCalledWith(token, viewer?.user.id);
  expect(await response.json()).toEqual({ ok: true, session });
  expect(response.headers.has("set-cookie")).toBe(false);
});

it("keeps malformed and spent links indistinguishable without exposing the active account", async () => {
  mocks.auth.mockResolvedValue({ user: { id: "current" } });
  mocks.consume.mockResolvedValue(false);
  const malformed = await verify("");
  const used = await verify(token);
  expect(mocks.consume).toHaveBeenCalledTimes(1);
  expect(malformed.status).toBe(400);
  expect(used.status).toBe(400);
  expect(await used.json()).toEqual(await malformed.json());
});

it("does not consume the link when rate limited", async () => {
  mocks.limit.mockResolvedValue(new Response(null, { status: 429 }));
  expect((await verify(token)).status).toBe(429);
  expect(mocks.consume).not.toHaveBeenCalled();
});
