import { describe, it, expect } from "vitest";
import {
  count,
  socialRange,
  rangeInput,
  reportingMidnight,
  socialDay,
  socialChange,
  socialRecommendations,
  interactionRate,
  type SocialContent,
} from "../model";
const now = new Date("2026-12-03T12:00:00Z");
describe("social reporting calendar", () => {
  it("uses complete Pacific days and equal prior windows", () => {
    expect(socialRange({ days: 30 }, now)).toMatchObject({
      current: { start: "2026-11-03", end: "2026-12-02" },
      previous: { start: "2026-10-04", end: "2026-11-02" },
      days: 30,
    });
    expect(
      socialRange({ days: 7 }, new Date("2026-12-03T01:00Z")).current.end,
    ).toBe("2026-12-01");
  });
  it("accepts full 31-day months and preserves the 90-day comparison bound", () => {
    const options = rangeInput.parse({ days: 31, platform: "instagram" });
    const date = new Date("2026-11-01T16:00Z");
    const result = socialRange(options, date);
    expect(result).toMatchObject({
      days: 31,
      current: { start: "2026-10-01", end: "2026-10-31" },
      previous: { start: "2026-08-31", end: "2026-09-30" },
    });
    expect(socialRange(result.current, date)).toEqual(result);
    expect(() =>
      socialRange(result.current, new Date("2026-12-26T12:00Z")),
    ).toThrow(/90 days/);
    expect(rangeInput.safeParse({ ...options, days: 32 }).success).toBe(false);
  });
  it("validates dates, range length, future days and historical comparison limits", () => {
    for (const input of [
      { start: "2026-11-31", end: "2026-12-01" },
      { start: "2026-11-01" },
      { start: "2026-10-31", end: "2026-12-01" },
      { start: "2026-12-02", end: "2026-12-01" },
      { start: "2026-12-03", end: "2026-12-03" },
      { start: "2026-09-01", end: "2026-09-05" },
    ])
      expect(() => socialRange(input, now)).toThrow();
  });
  it("converts midnight across both DST transitions", () => {
    expect(
      reportingMidnight("2026-03-09") - reportingMidnight("2026-03-08"),
    ).toBe(23 * 3600);
    expect(
      reportingMidnight("2026-11-02") - reportingMidnight("2026-11-01"),
    ).toBe(25 * 3600);
    expect(socialDay(new Date(reportingMidnight("2026-11-02") * 1000))).toBe(
      "2026-11-02",
    );
  });
});
describe("missing values and comparisons", () => {
  it("preserves zeros and rejects blanks, negatives and nonfinite values", () => {
    expect(count(0)).toBe(0);
    expect(count("12")).toBe(12);
    for (const value of [
      null,
      undefined,
      "",
      false,
      -1,
      NaN,
      Infinity,
      "x",
      {},
      [],
    ])
      expect(count(value)).toBeNull();
  });
  it("does not invent percentage baselines or tiny changes", () => {
    expect(socialChange(10, 0)).toEqual({
      label: "No baseline",
      tone: "neutral",
    });
    expect(socialChange(null, 20).tone).toBe("neutral");
    expect(socialChange(120, 100)).toEqual({ label: "+20%", tone: "positive" });
    expect(socialChange(80, 100).tone).toBe("negative");
    expect(socialChange(100.001, 100)).toEqual({
      label: "0%",
      tone: "neutral",
    });
  });
});
const item = (
  id: string,
  topic: string,
  reach: number,
  extra: Partial<SocialContent> = {},
): SocialContent => ({
  id,
  topic,
  platform: "instagram",
  caption: "Test",
  format: "IMAGE",
  publishedAt: "2026-11-28T12:00Z",
  observedAt: "2026-12-02T12:00Z",
  permalink: null,
  thumbnail: null,
  metrics: {
    reach,
    views: reach,
    likes: 1,
    comments: 1,
    shares: 1,
    saves: 1,
    clicks: 1,
    interactions: 5,
  },
  ...extra,
});
describe("grounded recommendations", () => {
  const posts = [0, 1, 2]
    .map((i) => item(String(i), "Tips", 200))
    .concat([3, 4, 5].map((i) => item(String(i), "Offers", 100)));
  it("uses comparable themes and reports evidence and uncertainty", () => {
    const result = socialRecommendations(posts, "discovery");
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ sample: 6 });
    expect(result[0].observation).toContain("100% higher median");
    expect(result[0].suggestion).toContain("not proof");
  });
  it("requires three measured posts on both sides", () => {
    expect(socialRecommendations(posts.slice(1), "discovery")).toEqual([]);
    expect(
      socialRecommendations(
        posts.map((p) => ({ ...p, metrics: { ...p.metrics, reach: null } })),
        "discovery",
      ),
    ).toEqual([]);
  });
  it.each(["platform", "format", "age", "young", "story"])(
    "does not compare incompatible %s cohorts",
    (kind) => {
      const changed = posts.map((p, i) =>
        i < 3
          ? p
          : {
              ...p,
              ...(kind === "platform"
                ? { platform: "facebook" as const }
                : kind === "format"
                  ? { format: "REEL" as const }
                  : kind === "age"
                    ? { publishedAt: "2026-11-30T12:00Z" }
                    : kind === "young"
                      ? { publishedAt: "2026-12-02T11:00Z" }
                      : { format: "STORY" as const }),
            },
      );
      expect(socialRecommendations(changed, "discovery")).toEqual([]);
    },
  );
  it("does not silently substitute views for missing reach", () => {
    expect(
      socialRecommendations(
        posts.map((p) => ({
          ...p,
          metrics: { ...p.metrics, reach: null, views: 1000 },
        })),
        "discovery",
      ),
    ).toEqual([]);
    expect(interactionRate(item("a", "a", 0))).toBeNull();
  });
});
