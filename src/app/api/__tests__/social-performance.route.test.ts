import { beforeEach, describe, it, expect, vi } from "vitest";
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    socialConnection: { findMany: vi.fn(), deleteMany: vi.fn() },
    socialContentObservation: { findUnique: vi.fn() },
    socialContentTopic: { upsert: vi.fn() },
  },
}));
vi.mock("@/lib/social/service", () => ({
  ownedSocialProperty: vi.fn(),
  loadSocialOverview: vi.fn(),
  loadSocialContent: vi.fn(),
}));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: vi.fn() }));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  ownedSocialProperty,
  loadSocialOverview,
  loadSocialContent,
} from "@/lib/social/service";
import { GET, DELETE } from "../social/properties/route";
import { POST as insights } from "../social/properties/[id]/insights/route";
import { POST as content } from "../social/properties/[id]/content/route";
import { PUT as topic } from "../social/properties/[id]/topic/route";
import { ServiceError } from "@/lib/service-error";
const context = { params: Promise.resolve({ id: "page-owned" }) },
  req = (body: unknown) =>
    new Request("https://app.test/api/social", {
      method: "POST",
      body: JSON.stringify(body),
    });
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
  vi.mocked(ownedSocialProperty).mockResolvedValue({
    id: "page-owned",
  } as never);
  vi.mocked(loadSocialOverview).mockResolvedValue({
    version: 1,
    propertyId: "page-owned",
  } as never);
  vi.mocked(loadSocialContent).mockResolvedValue({
    items: [],
    next: null,
  } as never);
});
describe("social API ownership and inputs", () => {
  it("requires authentication on every private entry point", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    for (const response of [
      await GET(),
      await DELETE(req({ connectionId: "x" })),
      await insights(req({ platform: "facebook" }), context),
      await content(req({ platform: "facebook" }), context),
      await topic(req({}), context),
    ])
      expect(response.status).toBe(401);
    expect(ownedSocialProperty).not.toHaveBeenCalled();
  });
  it("returns only owned metadata and excludes provider tokens and IDs", async () => {
    vi.mocked(prisma.socialConnection.findMany).mockResolvedValue([
      {
        id: "connection",
        displayName: "Business owner",
        tokenExpiresAt: new Date("2099-01-01"),
        updatedAt: new Date("2026-12-20T12:00:00Z"),
        accessToken: "secret",
        externalUserId: "123",
        properties: [
          {
            id: "page-owned",
            name: "Cafe",
            category: null,
            instagramUsername: "cafe",
            instagramId: "456",
            updatedAt: new Date("2026-12-20T11:00:00Z"),
            pageToken: "secret-page",
          },
        ],
      },
    ] as never);
    const response = await GET(),
      body = await response.text();
    expect(body).not.toContain("secret");
    expect(body).not.toContain("456");
    expect(JSON.parse(body).connections[0].properties[0].sourceRevision).toBe("2026-12-20T11:00:00.000Z:2026-12-20T12:00:00.000Z");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(prisma.socialConnection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "owner" } }),
    );
    expect(JSON.parse(body).connections[0].properties[0].hasInstagram).toBe(
      true,
    );
  });
  it("binds disconnect to current owner", async () => {
    vi.mocked(prisma.socialConnection.deleteMany).mockResolvedValue({
      count: 0,
    });
    expect((await DELETE(req({ connectionId: "someone-elses" }))).status).toBe(
      404,
    );
    expect(prisma.socialConnection.deleteMany).toHaveBeenCalledWith({
      where: { id: "someone-elses", userId: "owner" },
    });
  });
  it("never loads insights for an unowned Page", async () => {
    vi.mocked(ownedSocialProperty).mockRejectedValue(
      new ServiceError("Page not found", 404),
    );
    expect(
      (await insights(req({ platform: "facebook" }), context)).status,
    ).toBe(404);
    expect(loadSocialOverview).not.toHaveBeenCalled();
    expect(ownedSocialProperty).toHaveBeenCalledWith(
      "page-owned",
      "owner",
      "facebook",
    );
  });
  it("rejects injected provider resources and invalid dates", async () => {
    for (const body of [
      { platform: "facebook", token: "injected" },
      { platform: "personal" },
      { platform: "facebook", start: "2026-01-01" },
      { platform: "instagram", start: "2099-01-01", end: "2099-01-02" },
    ])
      expect((await insights(req(body), context)).status).toBe(400);
    expect(loadSocialOverview).not.toHaveBeenCalled();
  });
  it("returns private exact-scope comparison results", async () => {
    const response = await insights(
      req({ platform: "instagram", days: 7, force: true }),
      context,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(loadSocialOverview).toHaveBeenCalledWith(
      { id: "page-owned" },
      "instagram",
      expect.objectContaining({ days: 7 }),
      true,
    );
  });
  it("validates cursor bounds before making content reads", async () => {
    expect(
      (
        await content(
          req({ platform: "facebook", cursor: "x".repeat(10001) }),
          context,
        )
      ).status,
    ).toBe(400);
    expect(loadSocialContent).not.toHaveBeenCalled();
  });
  it("labels only content actually observed within the owned Page", async () => {
    vi.mocked(prisma.socialContentObservation.findUnique).mockResolvedValue(
      null,
    );
    expect(
      (
        await topic(
          req({ platform: "facebook", contentId: "123_456", topic: "Tips" }),
          context,
        )
      ).status,
    ).toBe(404);
    expect(prisma.socialContentTopic.upsert).not.toHaveBeenCalled();
    vi.mocked(prisma.socialContentObservation.findUnique).mockResolvedValue({
      id: "observed",
    } as never);
    const response = await topic(
      req({ platform: "facebook", contentId: "123_456", topic: " Tips " }),
      context,
    );
    expect(await response.json()).toEqual({ topic: "Tips" });
    expect(prisma.socialContentTopic.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: {
          propertyId: "page-owned",
          platform: "facebook",
          externalId: "123_456",
          topic: "Tips",
        },
      }),
    );
  });
});
