import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { planSchema } from "@/lib/experiments/model";
import { plan, baseline } from "@/lib/experiments/__tests__/fixture";
const m = vi.hoisted(() => ({
  user: "u",
  client: vi.fn(),
  property: vi.fn(),
  list: vi.fn(),
  find: vi.fn(),
  create: vi.fn(),
  limit: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/usage-rate-limit", () => ({
  enforceRateLimit: m.limit,
}));
vi.mock("@/lib/auth", () => ({
  auth: async () => (m.user ? { user: { id: m.user } } : null),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    client: { findFirst: m.client },
    socialProperty: { findFirst: m.property },
    performanceExperiment: {
      findMany: m.list,
      findFirst: m.find,
      createMany: m.create,
      updateMany: m.update,
    },
  },
}));
import { GET, POST, PATCH } from "../performance-experiments/route";
const scope = { provider: "meta", clientId: "c", sourceKey: "123" },
  id = "00000000-0000-4000-8000-000000000001";
const row = {
  id,
  userId: "u",
  clientId: "c",
  propertyId: null,
  provider: "meta",
  sourceKey: "123",
  status: "planned",
  version: 1,
  planJson: JSON.stringify(plan),
  outcomeJson: null,
  notes: null,
  createdAt: new Date("2026-11-10"),
  updatedAt: new Date("2026-11-10"),
};
const req = (body: unknown, method = "POST") =>
  new Request("https://test/api/performance-experiments", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const patch = (action: string, extra = {}) =>
  PATCH(req({ scope, id, version: 1, action, ...extra }, "PATCH"));
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-15T12:00Z"));
  m.user = "u";
  m.limit.mockResolvedValue(null);
  m.client.mockResolvedValue({
    id: "c",
    metaAdAccountId: "act_123",
    ga4PropertyId: "456",
    gscSiteUrl: "https://site.test/",
  });
  m.property.mockResolvedValue({ id: "p", instagramId: "ig" });
  m.list.mockResolvedValue([]);
  m.find.mockResolvedValue(row);
  m.create.mockResolvedValue({ count: 1 });
  m.update.mockResolvedValue({ count: 1 });
});
afterEach(() => vi.useRealTimers());
it("requires login and never queries records for anonymous requests", async () => {
  m.user = "";
  expect(
    (
      await GET(
        new Request("https://test/api?provider=meta&clientId=c&sourceKey=123"),
      )
    ).status,
  ).toBe(401);
  expect((await POST(req({ id, scope, plan }))).status).toBe(401);
  expect((await patch("start")).status).toBe(401);
  expect(m.list).not.toHaveBeenCalled();
});
it("checks client ownership and current source before reads or writes", async () => {
  m.client.mockResolvedValue(null);
  expect((await POST(req({ id, scope, plan }))).status).toBe(404);
  expect(m.client.mock.calls[0][0].where).toEqual({ id: "c", userId: "u" });
  expect(m.create).not.toHaveBeenCalled();
  m.client.mockResolvedValue({ id: "c", metaAdAccountId: "999" });
  expect((await patch("start")).status).toBe(409);
  expect(m.find).not.toHaveBeenCalled();
});
it("checks social ownership, linked Instagram and separates modes", async () => {
  const s = {
    provider: "social",
    propertyId: "p",
    sourceKey: "instagram:organic",
  };
  m.property.mockResolvedValue({ id: "p", instagramId: null });
  expect(
    (await GET(new Request("https://test/api?" + new URLSearchParams(s))))
      .status,
  ).toBe(404);
  expect(m.property.mock.calls[0][0].where).toEqual({
    id: "p",
    connection: { userId: "u" },
  });
  m.property.mockResolvedValue({ id: "p", instagramId: "ig" });
  expect(
    (await GET(new Request("https://test/api?" + new URLSearchParams(s))))
      .status,
  ).toBe(200);
  expect(m.list.mock.calls[0][0].where).toMatchObject({
    propertyId: "p",
    sourceKey: "instagram:organic",
    userId: "u",
    clientId: null,
  });
});
it("bounds the record list and keeps it private", async () => {
  m.list.mockResolvedValue(Array.from({ length: 101 }, () => row));
  const r = await GET(
    new Request("https://test/api?provider=meta&clientId=c&sourceKey=123"),
  );
  expect(r.headers.get("Cache-Control")).toBe("private, no-store");
  const value = await r.json();
  expect(value.experiments).toHaveLength(100);
  expect(value.hasMore).toBe(true);
  expect(m.list.mock.calls[0][0].take).toBe(101);
});
it("creates idempotently with no supplied owner/status/outcomes", async () => {
  expect((await POST(req({ id, scope, plan }))).status).toBe(200);
  expect(m.create.mock.calls[0][0]).toMatchObject({
    data: [
      {
        id,
        userId: "u",
        clientId: "c",
        propertyId: null,
        provider: "meta",
        sourceKey: "123",
        planJson: JSON.stringify(planSchema.parse(plan)),
      },
    ],
    skipDuplicates: true,
  });
  expect((await POST(req({ id, scope, plan, userId: "other" }))).status).toBe(
    400,
  );
});
it("does not expose another owner record on UUID collisions", async () => {
  m.find.mockResolvedValue({ ...row, userId: "other" });
  const r = await POST(req({ id, scope, plan }));
  expect(r.status).toBe(404);
  expect(await r.text()).not.toContain("planJson");
});
it("flags a changed payload on a create retry rather than silently discarding it", async () => {
  expect(
    (await POST(req({ id, scope, plan: { ...plan, title: "Different" } })))
      .status,
  ).toBe(409);
});
it("requires completed baseline days", async () => {
  const p = {
    ...plan,
    baselinePeriod: { start: "2026-11-09", end: "2026-11-15" },
    testPeriod: { start: "2026-11-16", end: "2026-11-22" },
  };
  expect((await POST(req({ id, scope, plan: p }))).status).toBe(400);
  expect(m.create).not.toHaveBeenCalled();
});
it("starts only on the planned start date and locks via optimistic version/status", async () => {
  expect((await patch("start")).status).toBe(200);
  expect(m.update.mock.calls[0][0]).toMatchObject({
    where: { id, userId: "u", version: 1, status: "planned", sourceKey: "123" },
    data: { status: "running", version: { increment: 1 } },
  });
  vi.setSystemTime(new Date("2026-11-14"));
  expect((await patch("start")).status).toBe(400);
  vi.setSystemTime(new Date("2026-11-22"));
  expect((await patch("start")).status).toBe(400);
});
it("rejects stale versions and concurrent writes", async () => {
  m.find.mockResolvedValue({ ...row, version: 2 });
  expect((await patch("start")).status).toBe(409);
  expect(m.update).not.toHaveBeenCalled();
  m.find.mockResolvedValue(row);
  m.update.mockResolvedValue({ count: 0 });
  expect((await patch("start")).status).toBe(409);
});
it("allows revisions only before starting", async () => {
  expect(
    (await patch("revise", { plan: { ...plan, title: "Updated" } })).status,
  ).toBe(200);
  m.find.mockResolvedValue({ ...row, status: "running" });
  expect((await patch("revise", { plan })).status).toBe(409);
});
it("requires running status, outcome lag and confirmation before closing", async () => {
  const payload = {
    outcome: baseline,
    notes: "Same cohort and attribution, no other major changes.",
    outcomesFinal: true,
  };
  expect((await patch("complete", payload)).status).toBe(409);
  m.find.mockResolvedValue({ ...row, status: "running" });
  expect((await patch("complete", payload)).status).toBe(400);
  vi.setSystemTime(new Date("2026-11-29"));
  expect(
    (await patch("complete", { ...payload, outcomesFinal: false })).status,
  ).toBe(400);
  expect((await patch("complete", payload)).status).toBe(200);
  expect(m.update.mock.calls.at(-1)![0].data).toMatchObject({
    status: "completed",
    outcomeJson: JSON.stringify(baseline),
  });
});
it("rejects impossible or missing outcomes and prevents re-closing", async () => {
  m.find.mockResolvedValue({ ...row, status: "running" });
  vi.setSystemTime(new Date("2026-11-29"));
  for (const outcome of [
    { ...baseline, qualified: 200 },
    { ...baseline, leads: 0, qualified: 0, customers: 0 },
  ])
    expect(
      (
        await patch("complete", {
          outcome,
          notes: "Notes",
          outcomesFinal: true,
        })
      ).status,
    ).toBe(400);
  m.find.mockResolvedValue({ ...row, status: "completed" });
  expect((await patch("stop", { notes: "Try rewriting" })).status).toBe(409);
});
it("keeps stop notes and does not fabricate outcome results", async () => {
  const r = await patch("stop", { notes: "Campaign paused unexpectedly." });
  expect(r.status).toBe(200);
  expect((await r.json()).experiment).toMatchObject({
    status: "stopped",
    outcome: null,
    notes: "Campaign paused unexpectedly.",
  });
});
it("scopes record updates so other client records remain inaccessible", async () => {
  m.find.mockResolvedValue(null);
  expect((await patch("start")).status).toBe(404);
  expect(m.find.mock.calls[0][0].where).toMatchObject({
    id,
    userId: "u",
    clientId: "c",
    sourceKey: "123",
  });
  expect(m.update).not.toHaveBeenCalled();
});

it("rejects cross-origin writes before touching stored experiments", async () => {
  const r = new Request("https://test/api/performance-experiments", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://foreign.test",
    },
    body: JSON.stringify({ id, scope, plan }),
  });
  expect((await POST(r)).status).toBe(403);
  expect(m.create).not.toHaveBeenCalled();
});
it("validates history cursors against owner and source", async () => {
  const request = (cursor: string) =>
    new Request(
      "https://test/api?provider=meta&clientId=c&sourceKey=123&cursor=" +
        cursor,
    );
  expect((await GET(request("bad"))).status).toBe(400);
  m.find.mockResolvedValue(null);
  expect((await GET(request(id))).status).toBe(404);
  m.find.mockResolvedValue({ id });
  expect((await GET(request(id))).status).toBe(200);
  expect(m.list.mock.calls.at(-1)![0]).toMatchObject({
    cursor: { id },
    skip: 1,
    where: { userId: "u", clientId: "c", sourceKey: "123" },
  });
});

it("requires the baseline cohort to finish the same outcome lag before saving", async () => {
  const immature = {
    ...plan,
    baselinePeriod: { start: "2026-11-08", end: "2026-11-14" },
  };
  expect((await POST(req({ id, scope, plan: immature }))).status).toBe(400);
  expect(m.create).not.toHaveBeenCalled();
  vi.setSystemTime(new Date("2026-11-16"));
  expect((await patch("start")).status).toBe(400);
});

it("checks GA4 and Search Console bindings independently of Meta", async () => {
  for (const [provider, key] of [
    ["ga4", "456"],
    ["gsc", "https://site.test/"],
  ]) {
    expect(
      (
        await GET(
          new Request(
            "https://test/api?" +
              new URLSearchParams({ provider, clientId: "c", sourceKey: key }),
          ),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await GET(
          new Request(
            "https://test/api?" +
              new URLSearchParams({
                provider,
                clientId: "c",
                sourceKey: "foreign",
              }),
          ),
        )
      ).status,
    ).toBe(409);
  }
});
it("limits writes without persisting a plan when the quota is exhausted", async () => {
  m.limit.mockResolvedValue(
    new Response(JSON.stringify({ error: "Too many requests" }), {
      status: 429,
    }),
  );
  expect((await POST(req({ id, scope, plan }))).status).toBe(429);
  expect(m.create).not.toHaveBeenCalled();
});

it("persists a CRM mapping contract alongside final aggregates without raw CRM rows", async () => {
  const { crmMapping } =
    await import("@/lib/experiments/__tests__/crm-fixture");
  m.find.mockResolvedValue({
    ...row,
    status: "running",
    planJson: JSON.stringify({ ...plan, crmMapping }),
  });
  vi.setSystemTime(new Date("2026-11-29"));
  const response = await patch("complete", {
    outcome: baseline,
    notes: "Verified milestone cohorts.",
    outcomesFinal: true,
    crmMapping,
  });
  expect(response.status).toBe(200);
  const saved = JSON.parse(m.update.mock.calls[0][0].data.outcomeJson);
  expect(saved).toMatchObject({
    schemaVersion: 2,
    values: baseline,
    crmMapping: { campaignId: "123" },
  });
  expect(saved).not.toHaveProperty("rows");
  expect((await response.json()).experiment).toMatchObject({
    outcome: baseline,
    outcomeCrmMapping: { campaignId: "123" },
  });
});
it("rejects a different final campaign, stage definition or currency when the baseline mapping is locked", async () => {
  const { crmMapping } =
    await import("@/lib/experiments/__tests__/crm-fixture");
  m.find.mockResolvedValue({
    ...row,
    status: "running",
    planJson: JSON.stringify({ ...plan, crmMapping }),
  });
  vi.setSystemTime(new Date("2026-11-29"));
  for (const mapping of [
    { ...crmMapping, campaignId: "999" },
    { ...crmMapping, stages: { ...crmMapping.stages, New: "qualified" } },
  ])
    expect(
      (
        await patch("complete", {
          outcome: baseline,
          notes: "Verified",
          outcomesFinal: true,
          crmMapping: mapping,
        })
      ).status,
    ).toBe(409);
  expect(
    (
      await patch("complete", {
        outcome: baseline,
        notes: "Verified",
        outcomesFinal: true,
        crmMapping: { ...crmMapping, currency: "INR" },
      })
    ).status,
  ).toBe(400);
  expect(m.update).not.toHaveBeenCalled();
});
it("reads imported mapping envelopes and rejects raw contact payloads or inconsistent record units", async () => {
  const { crmMapping } =
    await import("@/lib/experiments/__tests__/crm-fixture");
  m.list.mockResolvedValue([
    {
      ...row,
      outcomeJson: JSON.stringify({
        schemaVersion: 2,
        values: baseline,
        crmMapping,
      }),
    },
  ]);
  const value = await (
    await GET(
      new Request("https://test/api?provider=meta&clientId=c&sourceKey=123"),
    )
  ).json();
  expect(value.experiments[0]).toMatchObject({
    outcome: baseline,
    outcomeCrmMapping: { provider: "hubspot" },
  });
  expect(
    (
      await POST(
        req({
          id,
          scope,
          plan: {
            ...plan,
            crmMapping: {
              ...crmMapping,
              rawRows: [{ email: "ignored@example.test" }],
            },
          },
        }),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await POST(
        req({
          id,
          scope,
          plan: { ...plan, crmMapping: { ...crmMapping, unit: "purchase" } },
        }),
      )
    ).status,
  ).toBe(400);
});
