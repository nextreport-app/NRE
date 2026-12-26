import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { withoutSessionRefresh } from "../passive-session";

const { middleware, handler } = vi.hoisted(() => ({
  middleware: vi.fn(),
  handler: vi.fn(),
}));
vi.mock("next-auth", () => ({ default: () => ({ auth: () => middleware }) }));
vi.mock("@/lib/auth", () => ({ handlers: { GET: handler, POST: handler } }));

import proxy from "@/proxy";
import { GET, POST } from "@/app/api/auth/[...nextauth]/route";

const other = [
  "__Host-authjs.csrf-token=example; Path=/; Secure; HttpOnly",
  "authjs.callback-url=local; Expires=Thu, 31 Dec 2026 00:00:00 GMT; Path=/",
  "authjs.session-token-backup=independent; Path=/",
];
const clear = "__Secure-authjs.session-token=; Max-Age=0; Path=/; Secure; HttpOnly";
const refresh = "__Secure-authjs.session-token=old-viewer; Path=/; Secure; HttpOnly";
function reply(cookies: string[]) {
  const response = Response.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
  for (const value of cookies) response.headers.append("Set-Cookie", value);
  return response;
}

describe("late responses after signing out or switching accounts", () => {
  it.each([
    ["development", ["authjs.session-token=old-viewer; Path=/"]],
    ["HTTPS", [refresh]],
    ["split token", [
      "__Secure-authjs.session-token.0=one; Path=/; Secure",
      "__Secure-authjs.session-token.1=two; Path=/; Secure",
      "__Secure-authjs.session-token.2=; Path=/; Secure; Max-Age=0",
    ]],
  ] as const)("removes a %s refresh, keeping other cookies, headers and body", async (_, cookies) => {
    const response = withoutSessionRefresh(reply([other[0], ...cookies, ...other.slice(1)]));
    expect(response.headers.getSetCookie()).toEqual(other);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ ok: true });
  });

  it("keeps cleanup of an expired or invalid session", () => {
    const response = reply([clear, ...other]);
    expect(withoutSessionRefresh(response).headers.getSetCookie()).toEqual([clear, ...other]);
    expect(withoutSessionRefresh(undefined)).toBeUndefined();
  });

  it("filters a page response that arrives after the sign-out response", async () => {
    let finish!: (r: Response) => void;
    middleware.mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }));
    const pending = proxy(new NextRequest("https://example.test/clients"), {} as never);
    handler.mockResolvedValueOnce(reply([clear]));
    const logout = await POST(new NextRequest("https://example.test/api/auth/signout", { method: "POST" }));
    expect(logout.headers.getSetCookie()).toEqual([clear]);
    finish(reply([refresh, ...other]));
    expect((await pending)?.headers.getSetCookie()).toEqual(other);
  });

  it.each(["GET", "POST"] as const)("does not write a replacement on a session %s", async method => {
    handler.mockResolvedValueOnce(reply([refresh]));
    const route = method === "GET" ? GET : POST;
    const response = await route(new NextRequest("https://example.test/api/auth/session?from=tab", { method }));
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it.each([
    ["GET", "callback/google"],
    ["POST", "callback/credentials"],
  ] as const)("preserves the new sign-in cookie from %s %s", async (method, action) => {
    handler.mockResolvedValueOnce(reply([refresh, ...other]));
    const route = method === "GET" ? GET : POST;
    const response = await route(new NextRequest("https://example.test/api/auth/" + action, { method }));
    expect(response.headers.getSetCookie()).toEqual([refresh, ...other]);
  });
});

it("skips the session wrapper only for cookie-free public page reads", async () => {
  middleware.mockClear().mockImplementation(() => reply([]));
  for (const path of ["/", "/pricing", "/login"]) {
    const response = await proxy(new NextRequest("https://example.test" + path), {} as never);
    expect(response?.headers.get("x-middleware-next")).toBe("1");
  }
  expect(middleware).not.toHaveBeenCalled();
  for (const request of [
    new NextRequest("https://example.test/clients"),
    new NextRequest("https://example.test/pricing/private"),
    new NextRequest("https://example.test/api/auth/session"),
    new NextRequest("https://example.test/", { headers: { cookie: "authjs.session-token=example" } }),
    new NextRequest("https://example.test/login", { method: "POST" }),
  ]) await proxy(request, {} as never);
  expect(middleware).toHaveBeenCalledTimes(5);
});
