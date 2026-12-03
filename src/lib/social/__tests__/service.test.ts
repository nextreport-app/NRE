import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({
  prisma: {
    socialProperty: { findFirst: vi.fn() },
    socialSnapshot: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    socialAudienceObservation: {
      upsert: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    socialContentObservation: {
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    socialContentTopic: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/subscription", () => ({
  getSubscriptionStatus: vi.fn(() => ({ isBlocked: false })),
}));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: vi.fn() }));
vi.mock("../insights", () => ({ fetchSocialOverviewMetrics: vi.fn() }));
vi.mock("../content", () => ({
  fetchSocialContentList: vi.fn(),
  enrichSocialContent: vi.fn(),
}));
vi.mock("../graph", async (original) => ({
  ...(await original<typeof import("../graph")>()),
  socialGraph: vi.fn(),
}));
import { prisma } from "@/lib/prisma";
import { getSubscriptionStatus } from "@/lib/subscription";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { encryptMetaToken } from "@/lib/meta-token-storage";
import { fetchSocialOverviewMetrics } from "../insights";
import { fetchSocialContentList } from "../content";
import { socialGraph } from "../graph";
import {
  ownedSocialProperty,
  loadSocialOverview,
  loadSocialContent,
  socialVersion,
} from "../service";
import { socialRange } from "../model";
const stamp = new Date("2026-12-03T12:00Z"),
  range = socialRange({ days: 7 }, stamp);
const property = {
  id: "owned",
  pageId: "123",
  instagramId: "456",
  pageToken: "page-token",
  updatedAt: stamp,
  connection: {
    userId: "owner",
    updatedAt: stamp,
    tokenExpiresAt: new Date("2099-01-01"),
    user: { emailVerified: stamp },
  },
} as Awaited<ReturnType<typeof ownedSocialProperty>>;
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AUTH_SECRET", "test-encryption-key-at-least-32-characters");
  vi.mocked(getSubscriptionStatus).mockReturnValue({
    isBlocked: false,
  } as never);
  vi.mocked(prisma.socialProperty.findFirst).mockResolvedValue(
    property as never,
  );
  vi.mocked(prisma.socialAudienceObservation.findMany).mockResolvedValue([]);
  vi.mocked(prisma.socialContentObservation.findMany).mockResolvedValue([]);
  vi.mocked(prisma.socialContentTopic.findMany).mockResolvedValue([]);
  vi.mocked(fetchSocialOverviewMetrics).mockResolvedValue([]);
  vi.mocked(socialGraph).mockResolvedValue({
    id: "123",
    followers_count: 0,
    fan_count: 10,
  });
});
afterEach(() => vi.unstubAllEnvs());
describe("social persistence and cache boundaries", () => {
  it("resolves only the signed-in owner and requires verified active access", async () => {
    expect((await ownedSocialProperty("owned", "owner", "facebook")).id).toBe(
      "owned",
    );
    expect(prisma.socialProperty.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "owned", connection: { userId: "owner" } },
      }),
    );
    vi.mocked(prisma.socialProperty.findFirst).mockResolvedValue(null);
    await expect(
      ownedSocialProperty("owned", "other", "facebook"),
    ).rejects.toMatchObject({ status: 404 });
    vi.mocked(prisma.socialProperty.findFirst).mockResolvedValue({
      ...property,
      connection: { ...property.connection, user: { emailVerified: null } },
    } as never);
    await expect(
      ownedSocialProperty("owned", "owner", "facebook"),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("rejects unsupported Instagram and expired grants before data reads", async () => {
    vi.mocked(prisma.socialProperty.findFirst).mockResolvedValue({
      ...property,
      instagramId: null,
    } as never);
    await expect(
      ownedSocialProperty("owned", "owner", "instagram"),
    ).rejects.toMatchObject({ status: 409 });
    vi.mocked(prisma.socialProperty.findFirst).mockResolvedValue({
      ...property,
      connection: { ...property.connection, tokenExpiresAt: new Date(0) },
    } as never);
    await expect(
      ownedSocialProperty("owned", "owner", "facebook"),
    ).rejects.toMatchObject({ kind: "expired" });
  });
  it("accepts cache only for the same property, platform, range and grant version", async () => {
    const cached = {
      version: 1,
      sourceVersion: socialVersion(property),
      propertyId: "owned",
      platform: "facebook",
      range,
    };
    vi.mocked(prisma.socialSnapshot.findUnique).mockResolvedValue({
      updatedAt: new Date(),
      payload: JSON.stringify(cached),
    } as never);
    expect(await loadSocialOverview(property, "facebook", range)).toEqual(
      cached,
    );
    expect(socialGraph).not.toHaveBeenCalled();
    for (const change of [
      { propertyId: "other" },
      { platform: "instagram" },
      { sourceVersion: "old" },
      { range: { key: "other" } },
    ]) {
      vi.mocked(prisma.socialSnapshot.findUnique).mockResolvedValue({
        updatedAt: new Date(),
        payload: JSON.stringify({ ...cached, ...change }),
      } as never);
      await loadSocialOverview(property, "facebook", range);
    }
    expect(fetchSocialOverviewMetrics).toHaveBeenCalledTimes(4);
  });
  it("records a zero follower count without inventing earlier history", async () => {
    const result = await loadSocialOverview(property, "facebook", range, true);
    expect(result.followers).toBe(0);
    expect(result.audienceHistory).toEqual([]);
    expect(prisma.socialAudienceObservation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          propertyId: "owned",
          platform: "facebook",
          followers: 0,
        }),
      }),
    );
    expect(prisma.socialAudienceObservation.deleteMany).toHaveBeenCalled();
  });
  it("does not store results after the connection changed during refresh", async () => {
    vi.mocked(prisma.socialProperty.findFirst).mockResolvedValue({
      ...property,
      updatedAt: new Date("2099-01-01"),
    } as never);
    await expect(
      loadSocialOverview(property, "facebook", range, true),
    ).rejects.toMatchObject({ status: 409 });
    expect(prisma.socialSnapshot.upsert).not.toHaveBeenCalled();
  });
  it("enforces refresh limits before contacting Meta", async () => {
    vi.mocked(enforceRateLimit).mockResolvedValue(
      new Response(null, { status: 429 }) as never,
    );
    await expect(
      loadSocialOverview(property, "facebook", range, true),
    ).rejects.toMatchObject({ status: 429 });
    expect(fetchSocialOverviewMetrics).not.toHaveBeenCalled();
  });
  it("rejects plaintext, expired, cross-owner and cross-scope cursors", async () => {
    const base = {
      userId: "owner",
      propertyId: "owned",
      platform: "facebook",
      rangeKey: range.key + ":false",
      sourceVersion: socialVersion(property),
      after: "cursor",
      expires: Date.now() + 600000,
    };
    for (const cursor of [
      JSON.stringify(base),
      encryptMetaToken(JSON.stringify({ ...base, userId: "other" })),
      encryptMetaToken(JSON.stringify({ ...base, propertyId: "other" })),
      encryptMetaToken(JSON.stringify({ ...base, platform: "instagram" })),
      encryptMetaToken(
        JSON.stringify({ ...base, rangeKey: range.key + ":true" }),
      ),
      encryptMetaToken(JSON.stringify({ ...base, expires: 0 })),
      encryptMetaToken(JSON.stringify({ ...base, expires: undefined })),
    ])
      await expect(
        loadSocialContent(property, "facebook", range, { cursor }),
      ).rejects.toMatchObject({ status: 409 });
    expect(fetchSocialContentList).not.toHaveBeenCalled();
  });
  it("uses only a verified cursor token and never a next URL", async () => {
    const cursor = encryptMetaToken(
      JSON.stringify({
        userId: "owner",
        propertyId: "owned",
        platform: "facebook",
        rangeKey: range.key + ":false",
        sourceVersion: socialVersion(property),
        after: "provider-cursor",
        expires: Date.now() + 600000,
      }),
    );
    vi.mocked(fetchSocialContentList).mockResolvedValue({
      items: [],
      after: null,
      partial: false,
    });
    expect(
      (await loadSocialContent(property, "facebook", range, { cursor })).items,
    ).toEqual([]);
    expect(fetchSocialContentList).toHaveBeenCalledWith(
      "123",
      "page-token",
      "facebook",
      range.current,
      "provider-cursor",
      false,
    );
  });
});
