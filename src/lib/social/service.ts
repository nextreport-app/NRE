import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import { mapConcurrent } from "../concurrent-work";
import {
  decryptMetaToken,
  encryptMetaToken,
  isEncryptedMetaToken,
} from "../meta-token-storage";
import { getSubscriptionStatus } from "../subscription";
import { enforceRateLimit } from "../usage-rate-limit";
import { socialGraph, SocialGraphError } from "./graph";
import { fetchSocialOverviewMetrics } from "./insights";
import { fetchSocialContentList, enrichSocialContent } from "./content";
import { forEachConcurrent } from "../for-each-concurrent";
import {
  count,
  socialDay,
  type SocialPlatform,
  type SocialRange,
  type SocialOverview,
  type SocialContent,
  type SocialContentPage,
} from "./model";
export async function ownedSocialProperty(
  id: string,
  userId: string,
  platform: SocialPlatform,
  allowExpired = false,
) {
  const property = await prisma.socialProperty.findFirst({
    where: { id, connection: { userId } },
    include: { connection: { include: { user: true } } },
  });
  if (!property) throw new ServiceError("Page not found", 404);
  if (platform === "instagram" && !property.instagramId)
    throw new ServiceError(
      "Link an Instagram professional account to this Facebook Page, then reconnect.",
      409,
    );
  const user = property.connection.user;
  if (!user.emailVerified || getSubscriptionStatus(user).isBlocked)
    throw new ServiceError(
      "An active verified account is required to refresh social insights.",
      403,
    );
  if (!allowExpired && property.connection.tokenExpiresAt.getTime() <= Date.now())
    throw new SocialGraphError("expired");
  return property;
}
type Property = Awaited<ReturnType<typeof ownedSocialProperty>>;
export const socialVersion = (property: Property) =>
  `metrics-v2:${property.updatedAt.toISOString()}:${property.connection.updatedAt.toISOString()}`;
export async function confirmSocialProperty(property: Property) {
  const latest = await prisma.socialProperty.findFirst({
    where: {
      id: property.id,
      connection: { userId: property.connection.userId },
    },
    include: { connection: true },
  });
  if (
    !latest ||
    latest.updatedAt.getTime() !== property.updatedAt.getTime() ||
    latest.connection.updatedAt.getTime() !==
      property.connection.updatedAt.getTime()
  )
    throw new ServiceError(
      "This social connection changed. Reload the dashboard.",
      409,
    );
}
export async function loadSocialOverview(
  property: Property,
  platform: SocialPlatform,
  range: SocialRange,
  force = false,
): Promise<SocialOverview> {
  const version = socialVersion(property),
    stored = await prisma.socialSnapshot.findUnique({
      where: {
        propertyId_platform_rangeKey: {
          propertyId: property.id,
          platform,
          rangeKey: range.key,
        },
      },
    });
  if (!force && stored && Date.now() - stored.updatedAt.getTime() < 3600000) {
    try {
      const data = JSON.parse(stored.payload);
      if (
        data.version === 1 &&
        data.sourceVersion === version &&
        data.propertyId === property.id &&
        data.platform === platform &&
        data.range.key === range.key
      )
        return data;
    } catch {}
  }
  const limited = await enforceRateLimit(
    "social-overview",
    property.connection.userId,
    5,
    60,
  );
  if (limited)
    throw new ServiceError(
      "Please wait a minute before refreshing social insights again.",
      429,
      60,
    );
  const token = decryptMetaToken(property.pageToken),
    externalId =
      platform === "facebook" ? property.pageId : property.instagramId!;
  const metrics = await fetchSocialOverviewMetrics(
    externalId,
    token,
    platform,
    range.current,
    range.previous,
  );
  let followers: number | null = null,
    pageLikes: number | null = null;
  try {
    const profile = await socialGraph(
      externalId,
      {
        fields:
          platform === "facebook"
            ? "id,followers_count,fan_count"
            : "id,followers_count",
      },
      token,
    );
    if (profile.id !== externalId) throw new SocialGraphError("network");
    followers = count(profile.followers_count);
    pageLikes = platform === "facebook" ? count(profile.fan_count) : null;
  } catch (error) {
    if (error instanceof ServiceError && error.status === 503) throw error;
    if (
      error instanceof SocialGraphError &&
      ["expired", "rate"].includes(error.kind)
    )
      throw error;
  }
  await confirmSocialProperty(property);
  const fetchedAt = new Date(),
    day = socialDay(fetchedAt);
  if (followers !== null && followers <= 2147483647)
    await prisma.socialAudienceObservation.upsert({
      where: {
        propertyId_platform_day: { propertyId: property.id, platform, day },
      },
      create: { propertyId: property.id, platform, day, followers },
      update: { followers, observedAt: fetchedAt },
    });
  const observations = await prisma.socialAudienceObservation.findMany({
    where: { propertyId: property.id, platform },
    orderBy: { day: "desc" },
    take: 90,
    select: { day: true, followers: true },
  });
  const data: SocialOverview = {
    version: 1,
    propertyId: property.id,
    sourceVersion: version,
    platform,
    range,
    fetchedAt: fetchedAt.toISOString(),
    metrics,
    followers,
    pageLikes,
    availableModes: [
      "all",
      ...(["organic", "paid"] as const).filter((mode) =>
        metrics.some((metric) => metric.current[mode]?.value != null),
      ),
    ],
    audienceHistory: observations.reverse(),
    warnings: metrics.every((metric) => metric.current.all?.value == null)
      ? [
          "Meta has not returned date-range insights for this account yet. Content and current follower totals may still be available.",
        ]
      : [],
  };
  await prisma.socialSnapshot.upsert({
    where: {
      propertyId_platform_rangeKey: {
        propertyId: property.id,
        platform,
        rangeKey: range.key,
      },
    },
    create: {
      propertyId: property.id,
      platform,
      rangeKey: range.key,
      payload: JSON.stringify(data),
    },
    update: { payload: JSON.stringify(data) },
  });
  const before = new Date(Date.now() - 90 * 86400000);
  await Promise.all([prisma.socialSnapshot.deleteMany({
    where: { propertyId: property.id, updatedAt: { lt: before } },
  }), prisma.socialContentObservation.deleteMany({
    where: { propertyId: property.id, observedAt: { lt: before } },
  }), prisma.socialAudienceObservation.deleteMany({
    where: { propertyId: property.id, observedAt: { lt: before } },
  })]);
  return data;
}
interface ContentCursor {
  userId: string;
  propertyId: string;
  platform: SocialPlatform;
  rangeKey: string;
  sourceVersion: string;
  after: string;
  expires: number;
}
export async function loadSocialContent(
  property: Property,
  platform: SocialPlatform,
  range: SocialRange,
  options: { cursor?: string; stories?: boolean; force?: boolean },
): Promise<SocialContentPage> {
  const limited = await enforceRateLimit(
    "social-content",
    property.connection.userId,
    10,
    60,
  );
  if (limited)
    throw new ServiceError(
      "Please wait a minute before loading more content.",
      429,
      60,
    );
  let after: string | undefined;
  if (options.cursor) {
    try {
      if (!isEncryptedMetaToken(options.cursor)) throw Error();
      const value: ContentCursor = JSON.parse(decryptMetaToken(options.cursor));
      if (
        value.userId !== property.connection.userId ||
        value.propertyId !== property.id ||
        value.platform !== platform ||
        value.rangeKey !== `${range.key}:${!!options.stories}` ||
        value.sourceVersion !== socialVersion(property) ||
        typeof value.after !== "string" ||
        !value.after ||
        value.after.length > 2000 ||
        !Number.isFinite(value.expires) ||
        value.expires < Date.now() ||
        value.expires > Date.now() + 900000
      )
        throw Error();
      after = value.after;
    } catch {
      throw new ServiceError(
        "This content page expired. Reload content from the first page.",
        409,
      );
    }
  }
  const token = decryptMetaToken(property.pageToken),
    externalId =
      platform === "facebook" ? property.pageId : property.instagramId!;
  const list = await fetchSocialContentList(
      externalId,
      token,
      platform,
      range.current,
      after,
      !!options.stories,
    ),
    items: SocialContent[] = new Array(list.items.length);
  const previous = await prisma.socialContentObservation.findMany({
    where: {
      propertyId: property.id,
      platform,
      externalId: { in: list.items.map((item) => item.id) },
    },
  });
  const topics = await prisma.socialContentTopic.findMany({
    where: {
      propertyId: property.id,
      platform,
      externalId: { in: list.items.map((item) => item.id) },
    },
  });
  let partial = list.partial;
  await forEachConcurrent(
    list.items.map((item, index) => ({ item, index })),
    2,
    async ({ item, index }) => {
      const cached = previous.find((row) => row.externalId === item.id);
      let result: SocialContent | undefined;
      if (
        !options.force &&
        cached &&
        Date.now() - cached.observedAt.getTime() < 1800000
      )
        try {
          const payload = JSON.parse(cached.payload);
          if (
            payload.sourceVersion === socialVersion(property) &&
            payload.item?.id === item.id &&
            payload.item?.platform === platform
          )
            result = payload.item;
        } catch {}
      if (!result) {
        try {
          result = await enrichSocialContent(item, token);
        } catch (error) {
          if (error instanceof ServiceError && error.status === 503)
            throw error;
          if (
            error instanceof SocialGraphError &&
            ["expired", "rate"].includes(error.kind)
          )
            throw error;
          result = item;
          partial = true;
        }
        if (cached)
          try {
            const old = JSON.parse(cached.payload);
            if (
              old.sourceVersion === socialVersion(property) &&
              old.item?.id === item.id &&
              old.item?.platform === platform
            ) {
              const baseline =
                socialDay(old.item.observedAt) ===
                  socialDay(result.observedAt) && old.item.previous
                  ? old.item.previous
                  : {
                      observedAt: old.item.observedAt,
                      metrics: old.item.metrics,
                    };
              result.previous = baseline;
            }
          } catch {}
      }
      items[index] = {
        ...result,
        topic: topics.find((row) => row.externalId === item.id)?.topic ?? "",
      };
    },
  );
  await confirmSocialProperty(property);
  await mapConcurrent(items, 4, item =>
    prisma.socialContentObservation.upsert({
      where: {
        propertyId_platform_externalId: {
          propertyId: property.id,
          platform,
          externalId: item.id,
        },
      },
      create: {
        propertyId: property.id,
        platform,
        externalId: item.id,
        payload: JSON.stringify({
          sourceVersion: socialVersion(property),
          item,
        }),
        observedAt: new Date(item.observedAt),
      },
      update: {
        payload: JSON.stringify({
          sourceVersion: socialVersion(property),
          item,
        }),
        observedAt: new Date(item.observedAt),
      },
    }),
  );
  const next = list.after
    ? encryptMetaToken(
        JSON.stringify({
          userId: property.connection.userId,
          propertyId: property.id,
          platform,
          rangeKey: `${range.key}:${!!options.stories}`,
          sourceVersion: socialVersion(property),
          after: list.after,
          expires: Date.now() + 900000,
        } satisfies ContentCursor),
      )
    : null;
  return {
    items,
    next,
    fetchedAt: new Date().toISOString(),
    scope: options.stories ? "active-stories" : "published-period",
    partial,
    warnings: partial
      ? [
          "Some content metrics are unavailable. Missing values are not estimated.",
        ]
      : [],
  };
}
