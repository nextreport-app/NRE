vi.mock("@/lib/social/coach-capture", () => ({ coachNotifications: vi.fn().mockResolvedValue([]) }));
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    client: { findMany: vi.fn() },
    performanceInvestigation: { findMany: vi.fn() },
    scheduledReportRun: { findMany: vi.fn(), count: vi.fn() },
  },
}));
vi.mock("@/lib/agency-overview", () => ({ overviewRow: vi.fn((v) => v) }));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { GET as getNotifications } from "../notifications/route";
const GET = (query = "") =>
  getNotifications(
    new Request(`https://nextreport.net/api/notifications${query}`),
  );
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
  vi.mocked(prisma.client.findMany).mockResolvedValue([]);
  vi.mocked(prisma.performanceInvestigation.findMany).mockResolvedValue([]);
  vi.mocked(prisma.scheduledReportRun.findMany).mockResolvedValue([]);
  vi.mocked(prisma.scheduledReportRun.count).mockResolvedValue(0);
});
it("requires authentication before reading alerts", async () => {
  vi.mocked(auth).mockResolvedValue(null as never);
  expect((await GET()).status).toBe(401);
  expect(prisma.client.findMany).not.toHaveBeenCalled();
  expect(prisma.scheduledReportRun.findMany).not.toHaveBeenCalled();
});
it("scopes every notification source to the signed-in owner and disables shared caching", async () => {
  const response = await GET();
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(prisma.client.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ userId: "owner" }),
    }),
  );
  for (const call of vi.mocked(prisma.scheduledReportRun.findMany).mock.calls)
    expect(call[0]).toMatchObject({
      where: { schedule: { client: { userId: "owner" } } },
    });
  expect(prisma.scheduledReportRun.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ status: { in: ["FAILED", "REVIEW"] } }),
    }),
  );
  expect(prisma.scheduledReportRun.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ status: { in: ["READY", "APPROVED"] } }),
    }),
  );
  expect(prisma.scheduledReportRun.count).toHaveBeenCalledWith({
    where: {
      schedule: { client: { userId: "owner" } },
      status: { in: ["READY", "APPROVED", "FAILED", "REVIEW"] },
    },
  });
  expect(await response.json()).toMatchObject({
    items: [],
    total: 0,
    staleAccounts: 0,
  });
});

it("does not report an empty healthy feed when a source fails", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    vi.mocked(prisma.client.findMany).mockRejectedValueOnce(
      new Error("Database unavailable"),
    );
    const response = await GET();
    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data.error).toBeTruthy();
    expect(data).not.toHaveProperty("total", 0);
  } finally {
    log.mockRestore();
  }
});

it("supports loading more without reading an unbounded report history", async () => {
  await GET("?limit=40");
  expect(prisma.scheduledReportRun.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ take: 40 }),
  );
  vi.clearAllMocks();
  expect((await GET("?limit=999999")).status).toBe(400);
  expect(prisma.client.findMany).not.toHaveBeenCalled();
});
it("returns due investigation reminders only from the owner's active saved changes", async () => {
  vi.mocked(prisma.performanceInvestigation.findMany).mockResolvedValue([{
    id:"entry", sourceKey:"123", client:{id:"client",accountName:"Client",metaAdAccountId:"act_123"},
    baselineJson:JSON.stringify({timezone:"UTC",reviewPeriod:{startIso:"2020-01-01",endIso:"2020-01-03"},decision:{change:"Changed the form introduction"}}),
  }] as never);
  const body = await (await GET()).json();
  expect(body.total).toBe(1);
  expect(body.items[0]).toMatchObject({id:"investigation:entry",severity:"action"});
  expect(prisma.performanceInvestigation.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{userId:"owner",client:{userId:"owner"},status:"observing"}}));
});
