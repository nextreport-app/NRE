import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  fixture,
  mixedObjectiveFixture,
} from "@/lib/investigations/__tests__/fixture";
const m = vi.hoisted(() => ({
  user: "owner",
  client: vi.fn(),
  find: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  lock: vi.fn(),
  limit: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  auth: async () => (m.user ? { user: { id: m.user } } : null),
}));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: m.limit }));
vi.mock("@/lib/prisma", () => {
  const db = {
    client: { findFirst: m.client },
    performanceInvestigation: {
      findFirst: m.find,
      findMany: m.list,
      createMany: m.create,
      updateMany: m.update,
    },
    $queryRaw: m.lock,
  };
  return {
    prisma: {
      ...db,
      $transaction: async (fn: (db: unknown) => Promise<unknown>) => fn(db),
    },
  };
});
import { GET, POST, PATCH } from "../clients/[id]/investigations/route";
const context = { params: Promise.resolve({ id: "client" }) },
  id = "00000000-0000-4000-8000-000000000001";
const decision = {
  change: "Shortened the introduction to the form",
  hypothesis: "Less reading before the form may reduce abandonment",
  success: "more-outcomes",
  targetPercent: 15,
};
let client: Record<string, unknown>, saved: Record<string, unknown> | null;
const payload = () => ({
  id,
  sourceKey: "123",
  checkedAt: "2026-12-10T12:00:00.000Z",
  outcome: "metaLeads",
  campaignIds: ["1", "2"],
  decision,
});
const request = (body: unknown, method = "POST") =>
  new Request("https://test/api/clients/client/investigations", {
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
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-10T12:00Z"));
  m.user = "owner";
  saved = null;
  client = {
    id: "client",
    userId: "owner",
    metaAdAccountId: "123",
    currency: "USD",
    timezone: "UTC",
    performanceWindowDays: 7,
    performanceMonitorSnapshot: snapshot(),
    performanceMonitorLeaseUntil: null,
  };
  m.client.mockImplementation(async () => client);
  m.limit.mockResolvedValue(null);
  m.lock.mockResolvedValue([]);
  m.list.mockImplementation(async () => (saved ? [saved] : []));
  m.find.mockImplementation(async ({ where }) =>
    saved &&
    where.id === saved.id &&
    (!where.sourceKey || where.sourceKey === saved.sourceKey) &&
    (!where.userId || where.userId === saved.userId)
      ? saved
      : null,
  );
  m.create.mockImplementation(async ({ data }) => {
    saved ??= {
      ...data[0],
      version: 1,
      status: "observing",
      reviewJson: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    return { count: 1 };
  });
  m.update.mockImplementation(async ({ data }) => {
    saved = { ...saved, ...data, version: 2 };
    return { count: 1 };
  });
});
afterEach(() => vi.useRealTimers());
const list = () => GET(new Request("https://test/api?sourceKey=123"), context);
const reviewPayload = () => ({
  id,
  version: 1,
  sourceKey: "123",
  checkedAt: "2026-12-18T12:00:00.000Z",
  learning:
    "Outcome volume held steady. Keep the change and investigate lead qualification before another test.",
});
async function prepareReview() {
  await POST(request(payload()), context);
  vi.setSystemTime(new Date("2026-12-18T12:00Z"));
  Object.assign(client, {
    performanceCustomStart: "2026-12-11",
    performanceCustomEnd: "2026-12-17",
    performanceMonitorSnapshot: snapshot(true),
  });
}
it("requires authentication before any history or source access", async () => {
  m.user = "";
  expect((await list()).status).toBe(401);
  expect((await POST(request(payload()), context)).status).toBe(401);
  expect(m.client).not.toHaveBeenCalled();
});
it("enforces owner and current source binding for history and writes", async () => {
  m.client.mockResolvedValue(null);
  expect((await list()).status).toBe(404);
  expect(m.client.mock.calls[0][0].where).toEqual({
    id: "client",
    userId: "owner",
  });
  m.client.mockResolvedValue({ ...client, metaAdAccountId: "999" });
  expect((await POST(request(payload()), context)).status).toBe(409);
  expect(m.create).not.toHaveBeenCalled();
});
it("saves server-computed immutable evidence and retries idempotently", async () => {
  const response = await POST(request(payload()), context);
  expect(response.status).toBe(200);
  const entry = (await response.json()).entry;
  expect(entry.baseline.evidence.current).toBe(47);
  expect(entry.baseline.evidence.delta).toBe(17);
  expect(entry.baseline.reviewPeriod).toEqual({
    startIso: "2026-12-11",
    endIso: "2026-12-17",
  });
  expect(m.lock).toHaveBeenCalled();
  expect((await POST(request(payload()), context)).status).toBe(200);
  expect(m.create).toHaveBeenCalledTimes(1);
  expect(
    (
      await POST(
        request({ ...payload(), decision: { ...decision, targetPercent: 25 } }),
        context,
      )
    ).status,
  ).toBe(409);
});
it("rejects invented evidence, cross-origin writes and stale snapshots", async () => {
  expect(
    (await POST(request({ ...payload(), evidence: { current: 999 } }), context))
      .status,
  ).toBe(400);
  const cross = request(payload());
  cross.headers.set("Origin", "https://other.test");
  expect((await POST(cross, context)).status).toBe(403);
  expect(
    (
      await POST(
        request({ ...payload(), checkedAt: "2026-12-10T11:00:00.000Z" }),
        context,
      )
    ).status,
  ).toBe(409);
  expect(m.create).not.toHaveBeenCalled();
});
it("blocks unknown campaign scopes, incomplete counts and active updates", async () => {
  expect(
    (await POST(request({ ...payload(), campaignIds: ["unknown"] }), context))
      .status,
  ).not.toBe(200);
  const raw = JSON.parse(snapshot());
  raw.facts.campaigns[0].current.metaLeads = null;
  client.performanceMonitorSnapshot = JSON.stringify(raw);
  expect((await POST(request(payload()), context)).status).toBe(409);
  client.performanceMonitorSnapshot = snapshot();
  client.performanceMonitorLeaseUntil = new Date("2026-12-10T13:00Z");
  expect((await POST(request(payload()), context)).status).toBe(409);
});
it("scopes history and cursors to the owner and source with no-store responses", async () => {
  await POST(request(payload()), context);
  const response = await list();
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect((await response.json()).entries).toHaveLength(1);
  expect(m.list.mock.calls[0][0].where).toEqual({
    userId: "owner",
    clientId: "client",
    sourceKey: "123",
  });
  expect(
    (
      await GET(
        new Request("https://test/api?sourceKey=123&cursor=other"),
        context,
      )
    ).status,
  ).toBe(404);
});
it("reviews source figures against the frozen baseline and locks the final learning", async () => {
  await prepareReview();
  const response = await PATCH(request(reviewPayload(), "PATCH"), context);
  expect(response.status).toBe(200);
  const entry = (await response.json()).entry;
  expect(entry.review.assessment.state).toBe("target-not-met");
  expect(entry.baseline.evidence.current).toBe(47);
  expect(entry.review.evidence.current).toBe(47);
  expect(entry.version).toBe(2);
  expect((await PATCH(request(reviewPayload(), "PATCH"), context)).status).toBe(
    409,
  );
  expect(m.update).toHaveBeenCalledTimes(1);
});
it("rejects mismatched review dates, changed currencies and stale writes", async () => {
  await prepareReview();
  const raw = JSON.parse(snapshot(true));
  raw.facts.periodA.startIso = "2026-12-12";
  client.performanceMonitorSnapshot = JSON.stringify(raw);
  expect((await PATCH(request(reviewPayload(), "PATCH"), context)).status).toBe(
    409,
  );
  client.performanceMonitorSnapshot = snapshot(true);
  client.currency = "INR";
  expect((await PATCH(request(reviewPayload(), "PATCH"), context)).status).toBe(
    409,
  );
  client.currency = "USD";
  m.update.mockResolvedValue({ count: 0 });
  expect((await PATCH(request(reviewPayload(), "PATCH"), context)).status).toBe(
    409,
  );
});
it("does not review a still-running calendar window", async () => {
  await prepareReview();
  vi.setSystemTime(new Date("2026-12-17T12:00Z"));
  const raw = JSON.parse(snapshot(true));
  raw.checkedAt = "2026-12-17T12:00:00.000Z";
  client.performanceMonitorSnapshot = JSON.stringify(raw);
  expect(
    (
      await PATCH(
        request({ ...reviewPayload(), checkedAt: raw.checkedAt }, "PATCH"),
        context,
      )
    ).status,
  ).toBe(409);
});

it("saves only the selected lead campaign for a mixed-objective account and never treats missing traffic leads as zero", async () => {
  const raw = JSON.parse(snapshot());
  raw.facts = mixedObjectiveFixture();
  client.performanceMonitorSnapshot = JSON.stringify(raw);
  const response = await POST(
    request({ ...payload(), campaignIds: ["lead"] }),
    context,
  );
  expect(response.status).toBe(200);
  const entry = (await response.json()).entry;
  expect(entry.baseline.campaignIds).toEqual(["lead"]);
  expect(entry.baseline.evidence.current).toBe(47);
  expect(entry.baseline.evidence.cost).toBeCloseTo(7.38, 2);
  expect(entry.baseline.evidence.spend).toBe(346.81);
  expect(
    (
      await POST(
        request({ ...payload(), campaignIds: ["lead", "traffic"] }),
        context,
      )
    ).status,
  ).toBe(409);
});
it("freezes a chosen three-day window and reminder preference, rejecting changed retries", async () => {
  const body = {...payload(),reviewDays:3,reminderEnabled:false};
  const response = await POST(request(body),context);
  expect(response.status).toBe(200);
  const entry = (await response.json()).entry;
  expect(entry.baseline.reviewPeriod).toEqual({startIso:"2026-12-11",endIso:"2026-12-13"});
  expect(entry.baseline.reminderEnabled).toBe(false);
  expect((await POST(request({...body,reviewDays:4}),context)).status).toBe(409);
  expect((await POST(request({...body,reminderEnabled:true}),context)).status).toBe(409);
});
