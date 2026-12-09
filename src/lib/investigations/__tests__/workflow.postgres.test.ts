/** Opt-in disposable localhost database only. No configured production database is used. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fixture } from "./fixture";
vi.mock("@/lib/auth", () => ({
  auth: async () => ({ user: { id: identity.id } }),
}));
vi.mock("@/lib/usage-rate-limit", () => ({
  enforceRateLimit: async () => null,
}));
import { prisma } from "@/lib/prisma";
import { GET, POST, PATCH } from "@/app/api/clients/[id]/investigations/route";
const identity = { id: `investigation_${randomUUID()}` },
  clientId = `client_${randomUUID()}`,
  id = randomUUID(),
  url = process.env.INVESTIGATION_TEST_DATABASE_URL;
const context = { params: Promise.resolve({ id: clientId }) };
const makeRequest = (body: unknown, method = "POST") =>
  new Request("https://test/api", {
    method,
    headers: { "Content-Type": "application/json", Origin: "https://test" },
    body: JSON.stringify(body),
  });
function snapshot(review = false) {
  return JSON.stringify({
    version: 2,
    checkedAt: review ? "2026-12-18T12:00:00.000Z" : "2026-12-10T12:00:00.000Z",
    config: {
      metaAdAccountId: "123",
      currency: "USD",
      timezone: "UTC",
      performanceWindowDays: 7,
      ...(review
        ? {
            performanceCustomStart: "2026-12-11",
            performanceCustomEnd: "2026-12-17",
          }
        : {}),
    },
    facts: {
      ...fixture(),
      ...(review
        ? {
            periodA: { startIso: "2026-12-11", endIso: "2026-12-17" },
            periodB: { startIso: "2026-12-04", endIso: "2026-12-10" },
          }
        : {}),
    },
  });
}
describe.skipIf(!url)("saved investigation workflow on PostgreSQL", () => {
  beforeAll(async () => {
    const target = new URL(url!);
    if (
      !["localhost", "127.0.0.1"].includes(target.hostname) ||
      process.env.DATABASE_URL !== url
    )
      throw Error("Select a disposable local database explicitly.");
    await prisma.user.create({
      data: { id: identity.id, email: `${identity.id}@example.test` },
    });
    await prisma.client.create({
      data: {
        id: clientId,
        userId: identity.id,
        accountName: "Disposable investigation test",
        metaAdAccountId: "123",
        currency: "USD",
        timezone: "UTC",
        performanceMonitorSnapshot: snapshot(),
      },
    });
  });
  afterAll(async () => {
    vi.useRealTimers();
    await prisma.user.deleteMany({ where: { id: identity.id } });
    await prisma.$disconnect();
  });
  it("persists once under concurrent retries, saves one final review, isolates sources and cascades history", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00Z"));
    const body = {
      id,
      sourceKey: "123",
      checkedAt: "2026-12-10T12:00:00.000Z",
      outcome: "metaLeads",
      campaignIds: ["1", "2"],
      decision: {
        change: "Shortened the introduction to the form",
        hypothesis: "Less reading may reduce form abandonment",
        success: "more-outcomes",
        targetPercent: 15,
      },
    };
    const creates = await Promise.all(
      Array.from({ length: 4 }, () => POST(makeRequest(body), context)),
    );
    expect(creates.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(await prisma.performanceInvestigation.count({ where: { id } })).toBe(
      1,
    );
    const baseline = (
      await prisma.performanceInvestigation.findUniqueOrThrow({ where: { id } })
    ).baselineJson;
    const history = await GET(
      new Request("https://test/api?sourceKey=123"),
      context,
    );
    expect((await history.json()).entries[0].baseline.evidence.current).toBe(
      47,
    );
    vi.setSystemTime(new Date("2026-12-18T12:00Z"));
    await prisma.client.update({
      where: { id: clientId },
      data: {
        performanceCustomStart: "2026-12-11",
        performanceCustomEnd: "2026-12-17",
        performanceMonitorSnapshot: snapshot(true),
      },
    });
    const review = {
      id,
      sourceKey: "123",
      version: 1,
      checkedAt: "2026-12-18T12:00:00.000Z",
      learning:
        "Lead counts held steady; inspect qualification before changing budget again.",
    };
    const reviews = await Promise.all([
      PATCH(makeRequest(review, "PATCH"), context),
      PATCH(makeRequest(review, "PATCH"), context),
    ]);
    expect(reviews.map((r) => r.status).sort()).toEqual([200, 409]);
    const final = await prisma.performanceInvestigation.findUniqueOrThrow({
      where: { id },
    });
    expect(final.baselineJson).toBe(baseline);
    expect(final.version).toBe(2);
    expect(JSON.parse(final.reviewJson!).assessment.state).toBe(
      "target-not-met",
    );
    await prisma.client.update({
      where: { id: clientId },
      data: { metaAdAccountId: "999" },
    });
    expect(
      (await GET(new Request("https://test/api?sourceKey=123"), context))
        .status,
    ).toBe(409);
    expect(
      (
        await (
          await GET(new Request("https://test/api?sourceKey=999"), context)
        ).json()
      ).entries,
    ).toHaveLength(0);
    await prisma.client.delete({ where: { id: clientId } });
    expect(await prisma.performanceInvestigation.count({ where: { id } })).toBe(
      0,
    );
  });
});
