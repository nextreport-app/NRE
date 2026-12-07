import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("../graph", async (original) => ({
  ...(await original<typeof import("../graph")>()),
  socialGraph: vi.fn(),
}));
import { socialGraph, SocialGraphError } from "../graph";
import {
  normalizeSocialContent,
  fetchSocialContentList,
  enrichSocialContent,
} from "../content";
const raw = {
  id: "123_456",
  created_time: "2026-11-20T12:00:00Z",
  message: "A useful tip",
  permalink_url: "https://facebook.com/123/posts/456",
  reactions: { summary: { total_count: 0 } },
  comments: { summary: { total_count: 2 } },
  shares: { count: 3 },
};
beforeEach(() => {
  vi.mocked(socialGraph).mockReset();
});
describe("content scope and lifetime metrics", () => {
  it("preserves native zeros, safe captions and missing counters", () => {
    const item = normalizeSocialContent(raw, "facebook");
    expect(item.metrics).toMatchObject({
      likes: 0,
      comments: 2,
      shares: 3,
      interactions: 5,
      views: null,
    });
    expect(
      normalizeSocialContent({ ...raw, shares: undefined }, "facebook").metrics
        .interactions,
    ).toBeNull();
  });
  it("never puts a video file in an image thumbnail", () => {
    const item = normalizeSocialContent(
      {
        id: "1",
        timestamp: raw.created_time,
        media_type: "VIDEO",
        media_product_type: "REELS",
        media_url: "https://cdninstagram.com/clip.mp4",
      },
      "instagram",
    );
    expect(item.format).toBe("REEL");
    expect(item.thumbnail).toBeNull();
  });
  it("filters publication dates without attributing lifetime counts to a range", async () => {
    vi.mocked(socialGraph).mockResolvedValue({
      data: [raw, { ...raw, id: "123_789", created_time: "2026-11-10T12:00Z" }],
    });
    const result = await fetchSocialContentList("123", "token", "facebook", {
      start: "2026-11-15",
      end: "2026-11-25",
    });
    expect(result.items.map((item) => item.id)).toEqual(["123_456"]);
  });
  it("does not follow provider next URLs and rejects repeated cursors", async () => {
    vi.mocked(socialGraph).mockResolvedValue({
      data: [raw],
      paging: {
        next: "https://evil.test?access_token=secret",
        cursors: { after: "cursor" },
      },
    });
    const result = await fetchSocialContentList("123", "token", "facebook", {
      start: "2026-11-15",
      end: "2026-11-25",
    });
    expect(result.after).toBe("cursor");
    expect(socialGraph).toHaveBeenCalledTimes(1);
    await expect(
      fetchSocialContentList(
        "123",
        "token",
        "facebook",
        { start: "2026-11-15", end: "2026-11-25" },
        "cursor",
      ),
    ).rejects.toBeInstanceOf(SocialGraphError);
  });
  it("keeps active Stories separate from historical date filters", async () => {
    vi.mocked(socialGraph).mockResolvedValue({
      data: [
        { id: "42", creation_time: "2026-12-03T12:00Z", media_type: "VIDEO" },
      ],
    });
    const result = await fetchSocialContentList(
      "123",
      "token",
      "facebook",
      { start: "2026-11-15", end: "2026-11-25" },
      undefined,
      true,
    );
    expect(result.items[0].format).toBe("STORY");
    expect(socialGraph).toHaveBeenCalledWith(
      "123/stories",
      expect.objectContaining({ status: '["PUBLISHED"]' }),
      "token",
    );
  });
  it("accepts lifetime evidence only and keeps unsupported results missing", async () => {
    vi.mocked(socialGraph).mockImplementation(async (_path, params) =>
      params.metric === "post_media_view"
        ? {
            data: [
              {
                name: params.metric,
                period: "lifetime",
                values: [{ value: 100 }],
              },
            ],
          }
        : {
            data: [
              { name: params.metric, period: "day", values: [{ value: 50 }] },
            ],
          },
    );
    const result = await enrichSocialContent(
      normalizeSocialContent(raw, "facebook"),
      "token",
    );
    expect(result.metrics.views).toBe(100);
    expect(result.metrics.reach).toBeNull();
    expect(result.metrics.clicks).toBeNull();
  });
  it("propagates rate limiting instead of silently hammering provider", async () => {
    vi.mocked(socialGraph).mockRejectedValue(new SocialGraphError("rate"));
    await expect(
      enrichSocialContent(normalizeSocialContent(raw, "facebook"), "token"),
    ).rejects.toMatchObject({ kind: "rate" });
  });
});

it("keeps accessible Page posts when optional engagement fields are denied", async () => {
  vi.mocked(socialGraph)
    .mockRejectedValueOnce(new SocialGraphError("permission"))
    .mockResolvedValueOnce({
      data: [
        {
          id: raw.id,
          created_time: raw.created_time,
          message: raw.message,
          shares: { count: 3 },
          attachments: {
            data: [
              {
                media_type: "photo",
                type: "photo",
                media: {
                  image: { src: "https://scontent.fbcdn.net/photo.jpg" },
                },
              },
            ],
          },
        },
      ],
    });
  const result = await fetchSocialContentList("123", "token", "facebook", {
    start: "2026-11-15",
    end: "2026-11-25",
  });
  expect(result.partial).toBe(true);
  expect(result.items).toHaveLength(1);
  expect(result.items[0].metrics.likes).toBeNull();
  expect(vi.mocked(socialGraph).mock.calls[1][1].fields).not.toMatch(
    /comments|reactions/,
  );
  expect(result.items[0].metrics.shares).toBe(3);
  expect(result.items[0].thumbnail).toBe(
    "https://scontent.fbcdn.net/photo.jpg",
  );
});
it("keeps a denied Page list as an access error instead of an empty success", async () => {
  vi.mocked(socialGraph).mockRejectedValue(new SocialGraphError("permission"));
  await expect(
    fetchSocialContentList("123", "token", "facebook", {
      start: "2026-11-15",
      end: "2026-11-25",
    }),
  ).rejects.toMatchObject({ kind: "permission" });
});

it("loads optional Instagram Story replies as native lifetime counts, never message text", async () => {
  const story = normalizeSocialContent(
    { id: "123", timestamp: "2026-11-20T12:00:00Z", media_type: "IMAGE" },
    "instagram",
    true,
  );
  vi.mocked(socialGraph).mockImplementation(async (_path, params) => ({
    data: [
      {
        name: params.metric,
        total_value: { value: params.metric === "replies" ? 0 : 20 },
      },
    ],
  }));
  expect((await enrichSocialContent(story, "test-token")).metrics.replies).toBe(
    0,
  );
  expect(
    vi
      .mocked(socialGraph)
      .mock.calls.some(([, params]) => params.metric === "replies"),
  ).toBe(true);
  vi.mocked(socialGraph).mockClear();
  await enrichSocialContent({ ...story, format: "IMAGE" }, "test-token");
  expect(
    vi
      .mocked(socialGraph)
      .mock.calls.some(([, params]) => params.metric === "replies"),
  ).toBe(false);
  vi.mocked(socialGraph).mockRejectedValue(new SocialGraphError("unsupported"));
  expect(
    (await enrichSocialContent(story, "test-token")).metrics.replies,
  ).toBeNull();
});

it("extracts only named native link clicks and preserves a reported zero", async () => {
  const { nativeLinkClicks } = await import("../content");
  const raw = (value: unknown) => ({ data: [{ name: "post_clicks_by_type", period: "lifetime", values: [{ value }] }] });
  expect(nativeLinkClicks(raw({ "link clicks": 0, "photo view": 12 }))).toBe(0);
  expect(nativeLinkClicks(raw({ "photo view": 12 }))).toBeNull();
  expect(nativeLinkClicks(raw({ link_clicks: 3 }))).toBe(3);
  expect(nativeLinkClicks({ data: [{ name: "post_clicks", period: "lifetime", values: [{ value: 12 }] }] })).toBeNull();
});
it("uses native Instagram per-post follows without deriving them from other engagement", async () => {
  vi.mocked(socialGraph).mockImplementation(async (_path, params) => {
    if (params.metric === "follows") return { data: [{ name: "follows", period: "lifetime", values: [{ value: 2 }] }] };
    if (params.metric === "profile_visits") throw new SocialGraphError("unsupported");
    return { data: [] };
  });
  const item = normalizeSocialContent({ id: "123", timestamp: "2026-12-01T12:00Z", media_type: "IMAGE", like_count: 20, comments_count: 5 }, "instagram");
  const result = await enrichSocialContent(item, "token");
  expect(result.metrics.follows).toBe(2);
  expect(result.metrics.profileVisits).toBeUndefined();
  expect(result.metrics.linkClicks).toBeUndefined();
});
