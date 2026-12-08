import { beforeEach, expect, it, vi } from "vitest";
import { performanceClientSlugs } from "../performance-client-slug";
const m = vi.hoisted(() => ({ auth: vi.fn(), clients: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: { client: { findMany: m.clients } },
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Error(`REDIRECT:${url}`);
  },
  notFound: () => {
    throw Error("NOT_FOUND");
  },
}));
import { resolvePerformanceClient } from "../performance-client-route";
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.clients.mockResolvedValue([
    { id: "client-id", accountName: "Express Text" },
  ]);
});
it("redirects old client IDs to readable URLs while retaining explicit date context", async () => {
  await expect(
    resolvePerformanceClient("/performance/meta-ads", {
      client: "client-id",
      period: "30",
    }),
  ).rejects.toThrow(
    "REDIRECT:/performance/meta-ads?period=30&client=express-text",
  );
  expect(m.clients).toHaveBeenCalledWith({
    where: { userId: "owner" },
    select: { id: true, accountName: true },
  });
});
it("resolves the readable name to the internal ID without exposing other owners", async () => {
  expect(
    await resolvePerformanceClient("/performance/meta-ads", {
      client: "express-text",
    }),
  ).toBe("client-id");
  await expect(
    resolvePerformanceClient("/performance/meta-ads", {
      client: "other-owner",
    }),
  ).rejects.toThrow("NOT_FOUND");
});
it("gives duplicate and non-Latin names deterministic distinct destinations", () => {
  const clients = [
    { id: "a", accountName: "Express Text" },
    { id: "b", accountName: "Express Text" },
    { id: "c", accountName: "测试" },
    { id: "d", accountName: "测试" },
  ];
  const slugs = performanceClientSlugs(clients);
  expect(new Set(slugs.values()).size).toBe(4);
  expect(slugs.get("a")).toBe("express-text-a");
  expect([...performanceClientSlugs([...clients].reverse()).entries()]).toEqual(
    [...slugs.entries()],
  );
});
it("normalizes legacy social context links and requires authentication", async () => {
  await expect(
    resolvePerformanceClient("/performance/social", {
      contextClient: "client-id",
    }),
  ).rejects.toThrow("REDIRECT:/performance/social?client=express-text");
  m.auth.mockResolvedValue(null);
  await expect(
    resolvePerformanceClient("/performance/meta-ads", {
      client: "express-text",
    }),
  ).rejects.toThrow("REDIRECT:/login");
});
it("retains the budget section when resolving old client-ID alert links",async()=>{await expect(resolvePerformanceClient("/performance/meta-ads",{client:"client-id",section:"budget"})).rejects.toThrow("REDIRECT:/performance/meta-ads?section=budget&client=express-text")});
