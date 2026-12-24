import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({ auth: vi.fn(), clients: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { client: { findMany: m.clients } } }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw Error(`REDIRECT:${url}`); }, notFound: () => { throw Error("NOT_FOUND"); } }));
vi.mock("../revenue-dashboard", () => ({ RevenueDashboard: ({ initialClientId }: { initialClientId: string }) => <div>Revenue for {initialClientId}</div> }));
import Page from "@/app/(dashboard)/performance/revenue/page";
beforeEach(() => { vi.clearAllMocks(); m.auth.mockResolvedValue({ user: { id: "owner" } }); m.clients.mockResolvedValue([{ id: "one", accountName: "Test business", currency: "USD", timezone: "UTC" }]); });
it("requires authentication before reading client information", async () => {
  m.auth.mockResolvedValue(null);
  await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT:/login");
  expect(m.clients).not.toHaveBeenCalled();
});
it("uses only owned clients and preserves an explicit context", async () => {
  expect(renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ client: "one" }) })) ).toContain("Revenue for one");
  expect(m.clients).toHaveBeenCalledWith({ where: { userId: "owner" }, orderBy: { accountName: "asc" }, select: { id: true, accountName: true, currency: true, timezone: true } });
});
it("rejects foreign client bookmarks rather than opening another business", async () => {
  await expect(Page({ searchParams: Promise.resolve({ client: "foreign" }) })).rejects.toThrow("NOT_FOUND");
});
it("supports the empty and default-client entry states", async () => {
  expect(renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) })) ).toContain("Revenue for one");
  m.clients.mockResolvedValue([]);
  expect(renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) })) ).toContain("Revenue for ");
});
it("opens the owned client slug preserved by the global dashboard switcher", async () => {
  const { performanceHref } = await import("@/lib/performance-navigation");
  const href = performanceHref("/performance/revenue", "?client=test-business&period=7");
  expect(href).toBe("/performance/revenue?client=test-business");
  const client = new URL(href, "https://example.test").searchParams.get("client")!;
  expect(renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ client }) }))).toContain("Revenue for one");
  expect(m.clients).toHaveBeenCalledTimes(1);
});
it("distinguishes duplicate business names and rejects ambiguous bookmarks", async () => {
  m.clients.mockResolvedValue([{ id: "two", accountName: "Café" }, { id: "one", accountName: "Cafe" }]);
  expect(renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ client: "cafe-one" }) }))).toContain("Revenue for one");
  await expect(Page({ searchParams: Promise.resolve({ client: "cafe" }) })).rejects.toThrow("NOT_FOUND");
});
