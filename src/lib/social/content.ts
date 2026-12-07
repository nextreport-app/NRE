import { ServiceError } from "../service-error";
import { forEachConcurrent } from "../for-each-concurrent";
import { socialGraph, SocialGraphError, safeSocialUrl, text } from "./graph";
import {
  count,
  socialDay,
  type SocialContent,
  type SocialPlatform,
  type SocialPeriod,
} from "./model";
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
function summary(value: unknown) {
  return count(object(object(value).summary).total_count);
}
export function normalizeSocialContent(
  raw: Record<string, unknown>,
  platform: SocialPlatform,
  stories = false,
): SocialContent {
  const published = raw.timestamp ?? raw.created_time ?? raw.creation_time;
  if (typeof published !== "string" || !Number.isFinite(Date.parse(published)))
    throw Error("Content timestamp is unavailable.");
  const id = raw.id ?? raw.post_id ?? raw.media_id;
  if (typeof id !== "string" || !/^\d+(?:_\d+)?$/.test(id))
    throw Error("Invalid social content ID.");
  const attachment = object(
      (object(raw.attachments).data as unknown[] | undefined)?.[0],
    ),
    permalink = safeSocialUrl(
      raw.permalink ?? raw.permalink_url ?? raw.url,
      "permalink",
    ),
    type = String(
      raw.media_type ?? attachment.media_type ?? raw.status_type ?? "",
    ).toUpperCase(),
    product = String(
      raw.media_product_type ?? attachment.type ?? "",
    ).toUpperCase();
  const format = stories
    ? "STORY"
    : product === "REELS" ||
        product === "REEL" ||
        (permalink && /\/(?:reel|reels)\//.test(new URL(permalink).pathname))
      ? "REEL"
      : type === "CAROUSEL_ALBUM" || type === "ALBUM" || product === "ALBUM"
        ? "CAROUSEL"
        : type.includes("VIDEO")
          ? "VIDEO"
          : type === "IMAGE" || type === "PHOTO" || type.includes("PHOTO")
            ? "IMAGE"
            : type === "MOBILE_STATUS_UPDATE" ||
                (!attachment.media_type && platform === "facebook")
              ? "TEXT"
              : "OTHER";
  const likes =
      platform === "instagram" ? count(raw.like_count) : summary(raw.reactions),
    comments =
      platform === "instagram"
        ? count(raw.comments_count)
        : summary(raw.comments),
    shares = platform === "facebook" ? count(object(raw.shares).count) : null;
  return {
    id,
    platform,
    caption: text(raw.caption ?? raw.message),
    format,
    publishedAt: new Date(published).toISOString(),
    permalink,
    thumbnail: safeSocialUrl(
      raw.thumbnail_url ??
        (!type.includes("VIDEO") ? raw.media_url : undefined) ??
        raw.full_picture ??
        object(object(attachment.media).image).src,
      "image",
    ),
    topic: "",
    observedAt: new Date().toISOString(),
    metrics: {
      views: null,
      reach: null,
      likes,
      comments,
      shares,
      saves: null,
      clicks: null,
      ...(platform === "instagram" && format === "STORY"
        ? { replies: null }
        : {}),
      interactions:
        likes !== null && comments !== null && shares !== null
          ? likes + comments + shares
          : null,
    },
  };
}
export async function fetchSocialContentList(
  id: string,
  token: string,
  platform: SocialPlatform,
  period: SocialPeriod,
  after?: string,
  stories = false,
) {
  const path = stories
    ? `${id}/stories`
    : platform === "facebook"
      ? `${id}/published_posts`
      : `${id}/media`;
  const fields =
    stories && platform === "facebook"
      ? "id,post_id,media_id,creation_time,media_type,url"
      : platform === "facebook"
        ? "id,message,created_time,permalink_url,full_picture,status_type,attachments{media_type,type,media},shares,reactions.limit(0).summary(total_count),comments.limit(0).summary(total_count)"
        : "id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,like_count,comments_count";
  const params = {
    fields,
    limit: "8",
    ...(after ? { after } : {}),
    ...(stories && platform === "facebook"
      ? { status: JSON.stringify(["PUBLISHED"]) }
      : {}),
  };
  let data: Record<string, unknown>,
    restrictedFields = false;
  try {
    data = await socialGraph(path, params, token);
  } catch (error) {
    // Optional engagement edges must not hide otherwise accessible Page posts.
    if (
      platform !== "facebook" ||
      stories ||
      !(error instanceof SocialGraphError) ||
      !["permission", "unsupported"].includes(error.kind)
    )
      throw error;
    data = await socialGraph(
      path,
      {
        ...params,
        fields:
          "id,message,created_time,permalink_url,full_picture,status_type,attachments{media_type,type,media},shares",
      },
      token,
    );
    restrictedFields = true;
  }
  if (!Array.isArray(data.data)) throw new SocialGraphError("network");
  const items: SocialContent[] = [],
    seen = new Set<string>();
  let partial = restrictedFields;
  for (const value of data.data) {
    try {
      const item = normalizeSocialContent(object(value), platform, stories);
      if (seen.has(item.id)) throw new SocialGraphError("network");
      seen.add(item.id);
      const day = socialDay(item.publishedAt);
      if (stories || (day >= period.start && day <= period.end))
        items.push(item);
    } catch (error) {
      if (error instanceof SocialGraphError) throw error;
      partial = true;
    }
  }
  const paging = object(data.paging),
    cursor = object(paging.cursors).after;
  const last = data.data.at(-1) as Record<string, unknown> | undefined,
    stamp = last?.timestamp ?? last?.created_time;
  const exhausted =
    !stories &&
    typeof stamp === "string" &&
    Number.isFinite(Date.parse(stamp)) &&
    socialDay(stamp) < period.start;
  if (
    paging.next &&
    !exhausted &&
    (typeof cursor !== "string" ||
      !cursor ||
      cursor.length > 2000 ||
      cursor === after)
  )
    throw new SocialGraphError("network");
  return {
    items,
    after:
      !exhausted && paging.next && typeof cursor === "string" ? cursor : null,
    partial,
  };
}
function lifetime(raw: Record<string, unknown>, metric: string): number | null {
  if (!Array.isArray(raw.data)) return null;
  const items = raw.data.filter(
    (value) => value && typeof value === "object" && value.name === metric,
  );
  if (items.length !== 1) return null;
  const item = items[0],
    total = object(item.total_value);
  if (count(total.value) !== null) return count(total.value);
  if (
    item.period !== "lifetime" ||
    !Array.isArray(item.values) ||
    item.values.length !== 1
  )
    return null;
  return count(item.values[0]?.value);
}
/** Link clicks are a named native breakdown, never all post clicks. */
export function nativeLinkClicks(raw: Record<string, unknown>): number | null {
  if (!Array.isArray(raw.data)) return null;
  const rows = raw.data.filter((row) => row?.name === "post_clicks_by_type");
  if (
    rows.length !== 1 ||
    rows[0].period !== "lifetime" ||
    !Array.isArray(rows[0].values) ||
    rows[0].values.length !== 1
  )
    return null;
  const value = object(rows[0].values[0]?.value);
  return count(value["link clicks"] ?? value.link_clicks);
}
export async function enrichSocialContent(
  item: SocialContent,
  token: string,
): Promise<SocialContent> {
  const result = { ...item, metrics: { ...item.metrics } },
    specs: itemSpec[] =
      item.platform === "facebook"
        ? [
            {
              key: "views",
              metric: item.format === "STORY" ? "views" : "post_media_view",
            },
            {
              key: "reach",
              metric:
                item.format === "STORY"
                  ? "reach"
                  : "post_total_media_view_unique",
            },
            ...(item.format === "STORY"
              ? []
              : [
                  { key: "clicks" as const, metric: "post_clicks" },
                  { key: "linkClicks" as const, metric: "post_clicks_by_type" },
                ]),
          ]
        : [
            { key: "views", metric: "views" },
            { key: "reach", metric: "reach" },
            { key: "shares", metric: "shares" },
            { key: "saves", metric: "saved" },
            { key: "interactions", metric: "total_interactions" },
            ...(item.format === "STORY"
              ? [{ key: "replies" as const, metric: "replies" }]
              : [
                  { key: "follows" as const, metric: "follows" },
                  { key: "profileVisits" as const, metric: "profile_visits" },
                ]),
          ];
  await forEachConcurrent(specs, 2, async (spec) => {
    try {
      const raw = await socialGraph(
        `${item.id}/insights`,
        { metric: spec.metric, period: "lifetime" },
        token,
      );
      result.metrics[spec.key] =
        spec.key === "linkClicks"
          ? nativeLinkClicks(raw)
          : lifetime(raw, spec.metric);
    } catch (error) {
      if (error instanceof ServiceError && error.status === 503) throw error;
      if (
        error instanceof SocialGraphError &&
        ["expired", "rate"].includes(error.kind)
      )
        throw error; /* Unsupported/restricted content metrics remain unavailable. */
    }
  });
  result.observedAt = new Date().toISOString();
  return result;
}
type itemSpec = { key: keyof SocialContent["metrics"]; metric: string };
