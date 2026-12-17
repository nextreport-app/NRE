import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    socialContentObservation: { findMany: vi.fn() },
    socialProperty: { findFirst: vi.fn() },
    performanceExperiment: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/social/service", () => ({
  ownedSocialProperty: vi.fn(),
  confirmSocialProperty: vi.fn(),
  socialVersion: () => "version",
}));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: vi.fn() }));
vi.mock("@/lib/ai/client", () => ({
  callAI: vi.fn(),
  aiKeysFromEnv: () => ({}),
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  ownedSocialProperty,
  confirmSocialProperty,
} from "@/lib/social/service";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { callAI } from "@/lib/ai/client";
import { POST } from "../social/properties/[id]/content-plan/route";
import { ServiceError } from "@/lib/service-error";
const context = { params: Promise.resolve({ id: "owned-page" }) };
const body = {
  platform: "instagram",
  goal: "engagement",
  business: "Reporting software for small agencies",
  contentIds: ["1", "2", "3", "4"],
  referenceId: "1",
};
const request = (value: unknown = body, origin = "https://app.test") =>
  new Request(
    "https://app.test/api/social/properties/owned-page/content-plan",
    {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(value),
    },
  );
const plan = {
  hook: "Start with the finished report",
  caption: "Show how the workflow works.",
  steps: ["Record the finished report", "Show one import step"],
  callToAction: "See the sample report",
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-20T12:00Z"));
  vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
  vi.mocked(ownedSocialProperty).mockResolvedValue({
    id: "owned-page",
  } as never);
  vi.mocked(prisma.socialContentObservation.findMany).mockResolvedValue(
    ["1", "2", "3", "4"].map((id) => ({
      externalId: id,
      payload: JSON.stringify({
        sourceVersion: "version",
        item: {
          id,
          platform: "instagram",
          caption: "An owned reference caption",
          format: "REEL",
          observedAt: "2026-12-20T11:00Z",
          publishedAt: "2026-12-15T12:00Z",
          metrics: { reach: 1000, interactions: id === "1" ? 80 : 20 },
        },
      }),
    })) as never,
  );
  vi.mocked(prisma.socialProperty.findFirst).mockResolvedValue({
    id: "owned-page",
    pageId: "123",
    instagramId: "456",
  } as never);
  vi.mocked(prisma.performanceExperiment.findMany).mockResolvedValue([]);
  vi.mocked(callAI).mockResolvedValue(JSON.stringify(plan));
});
afterEach(() => vi.useRealTimers());
it("requires authentication before reading observations or calling AI", async () => {
  vi.mocked(auth).mockResolvedValue(null as never);
  expect((await POST(request(), context)).status).toBe(401);
  expect(prisma.socialContentObservation.findMany).not.toHaveBeenCalled();
  expect(callAI).not.toHaveBeenCalled();
});
it("checks ownership and subscription through the existing social access boundary", async () => {
  vi.mocked(ownedSocialProperty).mockRejectedValue(
    new ServiceError("Page not found", 404),
  );
  expect((await POST(request(), context)).status).toBe(404);
  expect(callAI).not.toHaveBeenCalled();
});
it("rejects cross-origin writes and fabricated analysis fields", async () => {
  expect(
    (await POST(request(body, "https://elsewhere.test"), context)).status,
  ).toBe(403);
  expect(
    (await POST(request({ ...body, relativeDifference: 999 }), context)).status,
  ).toBe(400);
  expect(callAI).not.toHaveBeenCalled();
});
it("recomputes evidence from owned observations and returns only validated creative output", async () => {
  const response = await POST(request(), context);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ plan, lessonsUsed: 0 });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(prisma.socialContentObservation.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        propertyId: "owned-page",
        platform: "instagram",
      }),
    }),
  );
  expect(callAI).toHaveBeenCalledWith(
    expect.stringContaining("An owned reference caption"),
    expect.anything(),
  );
  expect(confirmSocialProperty).toHaveBeenCalledOnce();
});
it("does not draft from an unsupported or stale comparison", async () => {
  expect(
    (await POST(request({ ...body, referenceId: "4" }), context)).status,
  ).toBe(409);
  vi.mocked(prisma.socialContentObservation.findMany).mockResolvedValue([]);
  expect((await POST(request(), context)).status).toBe(409);
  expect(callAI).not.toHaveBeenCalled();
});
it("limits provider usage and leaves missing AI output recoverable", async () => {
  vi.mocked(enforceRateLimit).mockResolvedValue(
    Response.json({ error: "Limit reached" }, { status: 429 }) as never,
  );
  expect((await POST(request(), context)).status).toBe(429);
  expect(callAI).not.toHaveBeenCalled();
  vi.mocked(enforceRateLimit).mockResolvedValue(null);
  vi.mocked(callAI).mockResolvedValue("[AI unavailable]");
  expect((await POST(request(), context)).status).toBe(503);
});
it("does not return a draft if the connected source changed during generation", async () => {
  vi.mocked(confirmSocialProperty).mockRejectedValue(
    new ServiceError("Connection changed", 409),
  );
  expect((await POST(request(), context)).status).toBe(409);
});
