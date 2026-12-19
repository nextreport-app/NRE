import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("next-auth", () => ({ default: () => ({ auth: (handler: unknown) => handler }) }));
import proxy from "@/proxy";
afterEach(() => vi.unstubAllEnvs());
function request(path: string) {
  return Object.assign(new NextRequest(`https://nextreport.net${path}`, { method: "POST" }), { auth: null });
}
it("lets signed machine callbacks reach their route-level verification without a browser session", async () => {
  vi.stubEnv("NEXTAUTH_URL", "https://nextreport.net");
  for (const path of ["/api/payments/webhook", "/api/meta/data-deletion", "/api/social/meta/data-deletion"]) {
    const response = await proxy(request(path) as never, {} as never);
    expect(response?.headers.get("x-middleware-next")).toBe("1");
    expect(response?.headers.get("location")).toBeNull();
  }
});
it("still requires authentication for client data and signed-in settings", async () => {
  vi.stubEnv("NEXTAUTH_URL", "https://nextreport.net");
  for (const path of ["/api/clients", "/api/account/integrations"]) {
    const response = await proxy(request(path) as never, {} as never);
    expect(response?.status).toBe(307);
    expect(new URL(response!.headers.get("location")!).pathname).toBe("/login");
  }
});
