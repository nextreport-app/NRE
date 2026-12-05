/** Opt-in disposable localhost database only. Never uses a configured production database. */
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
vi.mock("@/lib/auth", () => ({
  auth: async () => ({ user: { id: identity.id } }),
}));
vi.mock("@/lib/usage-rate-limit", () => ({
  enforceRateLimit: async () => null,
}));
import { prisma } from "@/lib/prisma";
import { GET, POST, PATCH } from "@/app/api/performance-experiments/route";
import { plan, baseline } from "./fixture";
import { crmMapping } from "./crm-fixture";
const identity = { id: `experiment_${randomUUID()}` },
  url = process.env.EXPERIMENT_TEST_DATABASE_URL;
const scope = {
  provider: "meta",
  clientId: `client_${randomUUID()}`,
  sourceKey: "123",
};
const req = (body: unknown, method = "POST") =>
  new Request("https://test/api/performance-experiments", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
describe.skipIf(!url)("persistent experiments on PostgreSQL", () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (
      !["localhost", "127.0.0.1"].includes(parsed.hostname) ||
      process.env.DATABASE_URL !== url
    )
      throw new Error("Select a disposable local database explicitly.");
    await prisma.user.create({
      data: { id: identity.id, email: `${identity.id}@example.test` },
    });
    await prisma.client.create({
      data: {
        id: scope.clientId,
        userId: identity.id,
        accountName: "Disposable test",
        metaAdAccountId: "123",
      },
    });
  });
  afterAll(async () => {
    vi.useRealTimers();
    await prisma.user.delete({ where: { id: identity.id } });
    await prisma.$disconnect();
  });
  it("persists once across concurrent retries, allows one concurrent start, preserves locked outcomes and cascades deletion", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T12:00Z"));
    const id = randomUUID(),
      responses = await Promise.all(
        Array.from({ length: 4 }, () => POST(req({ id, scope, plan }))),
      );
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(await prisma.performanceExperiment.count({ where: { id } })).toBe(1);
    const updates = await Promise.all([
      PATCH(req({ id, scope, version: 1, action: "start" }, "PATCH")),
      PATCH(req({ id, scope, version: 1, action: "start" }, "PATCH")),
    ]);
    expect(updates.map((r) => r.status).sort()).toEqual([200, 409]);
    vi.setSystemTime(new Date("2026-11-29T12:00Z"));
    expect(
      (
        await PATCH(
          req(
            {
              id,
              scope,
              version: 2,
              action: "complete",
              outcome: { ...baseline, qualified: 30 },
              notes:
                "Same cohort, observed improvement; other changes checked.",
              outcomesFinal: true,
            },
            "PATCH",
          ),
        )
      ).status,
    ).toBe(200);
    const saved = await prisma.performanceExperiment.findUniqueOrThrow({
      where: { id },
    });
    expect(saved.version).toBe(3);
    expect(saved.status).toBe("completed");
    expect(JSON.parse(saved.planJson).baseline).toEqual(baseline);
    const list = await GET(
      new Request("https://test/api?" + new URLSearchParams(scope)),
    );
    expect((await list.json()).experiments[0].outcome.qualified).toBe(30);
    expect(
      (
        await PATCH(
          req(
            {
              id,
              scope,
              version: 3,
              action: "revise",
              plan: { ...plan, title: "Rewrite past goal" },
            },
            "PATCH",
          ),
        )
      ).status,
    ).toBe(409);
    await prisma.client.delete({ where: { id: scope.clientId } });
    expect(await prisma.performanceExperiment.count({ where: { id } })).toBe(0);
  });
  it("persists CRM contracts with aggregate outcomes and restores them through the authenticated route", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T12:00Z"));
    const clientId = `client_${randomUUID()}`,
      id = randomUUID(),
      selected = { ...scope, clientId };
    await prisma.client.create({
      data: {
        id: clientId,
        userId: identity.id,
        accountName: "CRM disposable",
        metaAdAccountId: "123",
      },
    });
    expect(
      (await POST(req({ id, scope: selected, plan: { ...plan, crmMapping } })))
        .status,
    ).toBe(200);
    expect(
      (
        await PATCH(
          req({ id, scope: selected, version: 1, action: "start" }, "PATCH"),
        )
      ).status,
    ).toBe(200);
    vi.setSystemTime(new Date("2026-11-29T12:00Z"));
    const completed = await PATCH(
      req(
        {
          id,
          scope: selected,
          version: 2,
          action: "complete",
          outcome: baseline,
          crmMapping,
          notes: "Verified CRM milestone cohorts.",
          outcomesFinal: true,
        },
        "PATCH",
      ),
    );
    expect(completed.status).toBe(200);
    const saved = await prisma.performanceExperiment.findUniqueOrThrow({
      where: { id },
    });
    expect(JSON.parse(saved.outcomeJson!)).toMatchObject({
      schemaVersion: 2,
      values: baseline,
      crmMapping: { campaignId: "123" },
    });
    const list = await GET(
      new Request("https://test/api?" + new URLSearchParams(selected)),
    );
    expect((await list.json()).experiments[0]).toMatchObject({
      outcome: baseline,
      outcomeCrmMapping: { campaignId: "123" },
      plan: { crmMapping: { provider: "hubspot" } },
    });
    await prisma.client.delete({ where: { id: clientId } });
    expect(await prisma.performanceExperiment.count({ where: { id } })).toBe(0);
  });
  it("enforces the client-or-social relationship at the database boundary", async () => {
    await expect(
      prisma.performanceExperiment.create({
        data: {
          id: randomUUID(),
          userId: identity.id,
          provider: "meta",
          sourceKey: "123",
          planJson: JSON.stringify(plan),
        },
      }),
    ).rejects.toThrow();
  });
});
