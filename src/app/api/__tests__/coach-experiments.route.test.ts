import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
const db = vi.hoisted(() => ({
  socialProperty: { findFirst: vi.fn() },
  coachCapture: { createMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
  socialContentObservation: { findMany: vi.fn() },
  performanceExperiment: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    createMany: vi.fn(),
    updateMany: vi.fn(),
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/social/service", () => ({
  ownedSocialProperty: vi.fn(),
  socialVersion: () => "version",
}));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: vi.fn() }));
import { auth } from "@/lib/auth";
import { ownedSocialProperty } from "@/lib/social/service";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import {
  GET,
  POST,
  PATCH,
} from "../social/properties/[id]/coach-experiments/route";
import {
  coachPlan,
  publishedPost,
  referencePosts,
} from "@/lib/social/__tests__/coach-fixture";
import { recentCoachLessons } from "@/lib/social/coach-store";
import type { SocialContent } from "@/lib/social/model";
const context = { params: Promise.resolve({ id: "page" }) },
  id = "550e8400-e29b-41d4-a716-446655440000";
const body = {
  id,
  platform: "instagram",
  goal: "engagement",
  business: coachPlan.business,
  change: coachPlan.change,
  promotion: "unpromoted",
  draft: coachPlan.draft,
  referenceId: "1",
  contentIds: ["1", "2", "3", "4"],
};
// This fake store exercises API boundaries; SQL constraints are checked separately against the existing migration.
const rows = new Map<string, Record<string, unknown>>(),
  observations = new Map<string, SocialContent>();
let property = { id: "page", pageId: "123", instagramId: "456" };
const req = (
  value: unknown = body,
  method = "POST",
  origin = "https://app.test",
) =>
  new Request("https://app.test/api/social/properties/page/coach-experiments", {
    method,
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
const get = () =>
  new Request(
    "https://app.test/api/social/properties/page/coach-experiments?platform=instagram",
  );
const matches = (
  row: Record<string, unknown>,
  where: Record<string, unknown>,
) =>
  Object.entries(where).every(([key, value]) =>
    key === "property" ? true : row[key] === value,
  );
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
  db.coachCapture.updateMany.mockResolvedValue({count:1});
  rows.clear();
  observations.clear();
  referencePosts.forEach((p) => observations.set(p.id, structuredClone(p)));
  property = { id: "page", pageId: "123", instagramId: "456" };
  vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
  vi.mocked(ownedSocialProperty).mockImplementation(
    async () => property as never,
  );
  db.socialProperty.findFirst.mockImplementation(async ({ where }) =>
    where.id === "page" && where.connection.userId === "owner"
      ? property
      : null,
  );
  db.socialContentObservation.findMany.mockImplementation(async ({ where }) =>
    where.propertyId === "page"
      ? ([...observations.values()]
          .filter(
            (p) =>
              where.externalId.in.includes(p.id) &&
              p.platform === where.platform,
          )
          .map((p) => ({
            externalId: p.id,
            payload: JSON.stringify({ sourceVersion: "version", item: p }),
          })) as never)
      : [],
  );
  db.performanceExperiment.findFirst.mockImplementation(
    async ({ where }) =>
      ([...rows.values()].find((row) => matches(row, where)) as never) ?? null,
  );
  db.performanceExperiment.findMany.mockImplementation(
    async ({ where }) =>
      [...rows.values()].filter((row) => matches(row, where)) as never,
  );
  db.performanceExperiment.createMany.mockImplementation(async ({ data }) => {
    let count = 0;
    for (const row of data) {
      if (!rows.has(row.id)) {
        rows.set(row.id, {
          version: 1,
          status: "planned",
          notes: null,
          outcomeJson: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          clientId: null,
          ...row,
        });
        count++;
      }
    }
    return { count };
  });
  db.performanceExperiment.updateMany.mockImplementation(
    async ({ where, data }) => {
      const row = rows.get(where.id);
      if (!row || !matches(row, where)) return { count: 0 };
      rows.set(where.id, {
        ...row,
        ...data,
        version: Number(row.version) + 1,
        updatedAt: new Date(),
      });
      return { count: 1 };
    },
  );
});
afterEach(() => vi.useRealTimers());
it("requires authentication for every journal operation", async () => {
  vi.mocked(auth).mockResolvedValue(null as never);
  for (const response of [
    await GET(get(), context),
    await POST(req(), context),
    await PATCH(req({}, "PATCH"), context),
  ])
    expect(response.status).toBe(401);
  expect(db.performanceExperiment.createMany).not.toHaveBeenCalled();
});
it("saves a private, server-derived plan exactly once across concurrent retries and refresh", async () => {
  const responses = await Promise.all([
    POST(req(), context),
    POST(req(), context),
  ]);
  expect(responses.every((r) => [200, 201].includes(r.status))).toBe(true);
  expect(rows.size).toBe(1);
  const response = await GET(get(), context),
    data = await response.json();
  expect(data.experiments[0]).toMatchObject({
    status: "planned",
    plan: {
      business: coachPlan.business,
      draft: coachPlan.draft,
      reference: { id: "1" },
    },
  });
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(rows.get(id)).toMatchObject({
    provider: "social",
    sourceKey: "coach:instagram:456",
    userId: "owner",
    propertyId: "page",
  });
  expect(
    (
      await POST(
        req({ ...body, change: "A different experiment entirely" }),
        context,
      )
    ).status,
  ).toBe(409);
});
it("rejects cross-origin writes, invented baseline values and unsupported references", async () => {
  expect(
    (await POST(req(body, "POST", "https://elsewhere.test"), context)).status,
  ).toBe(403);
  expect((await POST(req({ ...body, baseline: 999 }), context)).status).toBe(
    400,
  );
  expect((await POST(req({ ...body, referenceId: "4" }), context)).status).toBe(
    409,
  );
  expect(rows.size).toBe(0);
});
it("isolates accounts, source bindings and history cursors", async () => {
  await POST(req(), context);
  vi.mocked(auth).mockResolvedValue({ user: { id: "other" } } as never);
  expect((await GET(get(), context)).status).toBe(404);
  vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
  property.instagramId = "different";
  expect((await (await GET(get(), context)).json()).experiments).toEqual([]);
  expect(
    (await GET(new Request(get().url + "&cursor=" + id), context)).status,
  ).toBe(404);
});
it("links a new published post, waits for maturity and stores a final observed review", async () => {
  await POST(req(), context);
  const action = (extra: object, version = 1) =>
    req({ id, platform: "instagram", version, ...extra }, "PATCH");
  expect(
    (
      await PATCH(
        action({ action: "publish", postId: "1", promotion: "unpromoted" }),
        context,
      )
    ).status,
  ).toBe(409);
  vi.setSystemTime(new Date("2026-12-21T13:00:00Z"));
  observations.set("5", {
    ...publishedPost,
    observedAt: "2026-12-21T13:00:00.000Z",
  });
  expect(
    (
      await PATCH(
        action({ action: "publish", postId: "5", promotion: "unpromoted" }),
        context,
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await PATCH(
        action({ action: "review", notes: "Test used the new opening" }, 2),
        context,
      )
    ).status,
  ).toBe(409);
  vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
  observations.set("5", publishedPost);
  const response = await PATCH(
    action({ action: "review", notes: "Test used the new opening" }, 2),
    context,
  );
  expect(response.status).toBe(200);
  expect((await response.json()).experiment).toMatchObject({
    status: "completed",
    publication: { review: { kind: "higher", value: 4, baseline: 2 } },
    notes: "Test used the new opening",
  });
  expect(
    await recentCoachLessons("page", "owner", "instagram", "engagement"),
  ).toEqual([expect.stringContaining("Recorded outcome: higher")]);
  expect(
    await recentCoachLessons("page", "owner", "instagram", "website"),
  ).toEqual([]);
  expect(
    (
      await PATCH(
        action({ action: "stop", notes: "Changing my mind" }, 3),
        context,
      )
    ).status,
  ).toBe(409);
});
it("permits only one concurrent state transition and enforces write limits", async () => {
  await POST(req(), context);
  const stop = () =>
    PATCH(
      req(
        {
          id,
          version: 1,
          platform: "instagram",
          action: "stop",
          notes: "Not publishing this test",
        },
        "PATCH",
      ),
      context,
    );
  expect(
    (await Promise.all([stop(), stop()])).map((r) => r.status).sort(),
  ).toEqual([200, 409]);
  vi.mocked(enforceRateLimit).mockResolvedValue(
    Response.json({ error: "Limit reached" }, { status: 429 }) as never,
  );
  expect(
    (
      await POST(
        req({ ...body, id: "650e8400-e29b-41d4-a716-446655440000" }),
        context,
      )
    ).status,
  ).toBe(429);
});

it("does not bind an old-source plan to a newly linked Instagram account",async()=>{
  vi.mocked(ownedSocialProperty).mockResolvedValue({...property} as never);
  property = {...property, instagramId:"789"};
  const response=await POST(req(),context);
  expect(response.status).toBe(409);
  expect(db.performanceExperiment.createMany).not.toHaveBeenCalled();
});

it("reviews durable capture after dashboard observations were replaced", async () => {
  await POST(req(),context);
  const row=rows.get(id)!;
  rows.set(id,{...row,status:"running",outcomeJson:JSON.stringify({schemaVersion:1,post:coachPlan.reference,promotion:"unpromoted",review:null})});
  const {freezeCoachObservation}=await import("@/lib/social/coach-journal");
  const publication={schemaVersion:1,post:freezeCoachObservation(publishedPost),promotion:"unpromoted",review:null};
  rows.set(id,{...rows.get(id)!,outcomeJson:JSON.stringify(publication),capture:{captureEnabled:true,emailEnabled:false,state:"captured",dueAt:new Date("2026-12-26T11:00:00Z"),updatedAt:new Date(),errorCode:null,capturedJson:JSON.stringify(freezeCoachObservation(publishedPost))}});
  vi.setSystemTime(new Date("2026-12-29")); observations.clear();
  const result=await PATCH(req({id,version:1,platform:"instagram",action:"review",notes:"Changed opening and kept the format"},"PATCH"),context);
  expect(result.status).toBe(200);
  expect((await result.json()).experiment.publication.review).toMatchObject({kind:"higher",value:4});
});
it("updates only this running experiment's capture and email preferences", async () => {
  await POST(req(),context); rows.set(id,{...rows.get(id)!,status:"running",outcomeJson:JSON.stringify({schemaVersion:1,post:coachPlan.reference,promotion:"unpromoted",review:null})});
  const result=await PATCH(req({id,version:1,platform:"instagram",action:"automation",captureEnabled:false,emailEnabled:true},"PATCH"),context);
  expect(result.status).toBe(200);
  expect(db.coachCapture.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({experimentId:id,experiment:expect.objectContaining({userId:"owner",version:2})}),data:expect.objectContaining({captureEnabled:false,emailEnabled:true})}));
});
