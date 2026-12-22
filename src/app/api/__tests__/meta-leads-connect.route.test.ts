import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
const m = vi.hoisted(() => ({
  bind: vi.fn(async (...args: unknown[]) => args[1]),
}));
vi.mock("@/lib/auth", () => ({
  auth: async () => ({ user: { id: "owner" } }),
}));
vi.mock("@/lib/client-provider-oauth", () => ({ bindProviderOAuth: m.bind }));
import { GET } from "../meta/connect/route";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("META_APP_ID", "test-app");
  vi.stubEnv("META_APP_SECRET", "test-secret");
  vi.stubEnv("META_LEADS_ENABLED", "false");
});
afterEach(() => vi.unstubAllEnvs());
it("keeps ordinary reporting consent read-only with optional profile email", async () => {
  const res = await GET(
    new NextRequest("https://test/api/meta/connect?clientId=c"),
  );
  expect(new URL(res.headers.get("Location")!).searchParams.get("scope")).toBe(
    "ads_read,email",
  );
  expect(m.bind).toHaveBeenCalledTimes(1);
});
it("does not start an unconfigured optional lead consent flow", async () => {
  const res = await GET(
    new NextRequest("https://test/api/meta/connect?clientId=c&feature=leads"),
  );
  expect(res.headers.get("Location")).toContain(
    "meta_ads_error=leads_not_available",
  );
  expect(m.bind).not.toHaveBeenCalled();
});
it("uses the same owner/client-bound OAuth state with an explicit lead permission request", async () => {
  vi.stubEnv("META_LEADS_ENABLED", "true");
  const res = await GET(
    new NextRequest("https://test/api/meta/connect?clientId=c&feature=leads"),
  );
  const url = new URL(res.headers.get("Location")!);
  expect(url.searchParams.get("scope")).toContain("leads_retrieval");
  expect(new Set(url.searchParams.get("scope")!.split(","))).toEqual(
    new Set([
      "ads_read",
      "ads_management",
      "business_management",
      "pages_manage_ads",
      "pages_show_list",
      "pages_read_engagement",
      "leads_retrieval",
    ]),
  );
  expect(url.searchParams.get("scope")).not.toContain("pages_manage_metadata");
  expect(url.searchParams.get("auth_type")).toBe("rerequest");
  expect(m.bind.mock.calls[0][2]).toBe("meta");
  expect(m.bind.mock.calls[0][3]).toBe("owner");
  expect(m.bind.mock.calls[0][4]).toBe(url.searchParams.get("state"));
});


it("sends Meta the public callback URL when Next listens on localhost", async () => {
  vi.stubEnv("NEXTAUTH_URL", "https://nextreport.net");
  const res = await GET(new NextRequest("https://localhost:3001/api/meta/connect"));
  expect(new URL(res.headers.get("Location")!).searchParams.get("redirect_uri"))
    .toBe("https://nextreport.net/api/meta/callback");
});
