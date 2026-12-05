import { beforeEach, afterEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({ find: vi.fn(), sync: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { crmSource: { findMany: m.find } },
}));
vi.mock("@/lib/crm-sync/service", () => ({ syncCrm: m.sync }));
import { GET } from "../cron/crm-sync/route";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "CRON_TEST");
  m.find.mockResolvedValue([
    { clientId: "c", version: 2, client: { userId: "u" } },
  ]);
  m.sync.mockResolvedValue({});
});
afterEach(() => vi.unstubAllEnvs());
it("does not invoke CRM reads without the cron bearer secret", async () => {
  expect(
    (await GET(new Request("https://app.test/api/cron/crm-sync"))).status,
  ).toBe(401);
  expect(m.find).not.toHaveBeenCalled();
});
it("attempts only opted-in configured queued sources and reports bounded counts", async () => {
  const response = await GET(
    new Request("https://app.test/api/cron/crm-sync", {
      headers: { Authorization: "Bearer CRON_TEST" },
    }),
  );
  expect(await response.json()).toEqual({ synced: 1, failed: 0, remaining: 0 });
  expect(m.find.mock.calls[0][0]).toMatchObject({
    where: { autoSync: true, configJson: { not: null } },
    take: 10,
  });
  expect(m.sync.mock.calls[0]).toEqual(["c", "u", 2]);
});
