import { describe, expect, it } from "vitest";
import { buildContentBrief, contentGoalValue } from "../content-brief";
import { parseContentPlan, contentPlanPrompt } from "../content-plan";
import type { SocialContent } from "../model";
const now = Date.parse("2026-12-20T12:00:00Z");
const post = (
  id: string,
  events = 20,
  extra: Partial<SocialContent> = {},
): SocialContent => ({
  id,
  platform: "instagram",
  caption: `Post ${id}`,
  format: "REEL",
  publishedAt: "2026-12-15T12:00:00Z",
  observedAt: "2026-12-20T11:00:00Z",
  permalink: null,
  thumbnail: null,
  topic: "",
  metrics: {
    reach: 1000,
    views: 2000,
    likes: events,
    comments: 0,
    shares: 0,
    saves: 0,
    clicks: 80,
    linkClicks: 10,
    interactions: events,
  },
  ...extra,
});
const posts = () => [post("1", 80), post("2"), post("3"), post("4")];
describe("post-level evidence screening", () => {
  it("compares one recorded result with an explicit peer median and retains source evidence", () => {
    const brief = buildContentBrief(posts(), "engagement", now);
    expect(brief).toMatchObject({
      eligible: 4,
      finding: {
        post: { id: "1" },
        value: 8,
        baseline: 2,
        relativeDifference: 300,
      },
    });
    expect(brief.finding?.peers.map((p) => p.id)).toEqual(["2", "3", "4"]);
    expect(brief.next).toContain("one thing at a time");
  });
  it.each([
    "young",
    "stale",
    "future",
    "format",
    "platform",
    "age",
    "reach",
    "missing",
    "story",
    "invalid",
  ])("does not substitute an incompatible %s peer", (reason) => {
    const items = posts();
    const p = items[3];
    if (reason === "young") p.publishedAt = "2026-12-19T12:00:00Z";
    if (reason === "stale") p.observedAt = "2026-12-18T12:00:00Z";
    if (reason === "future") p.observedAt = "2026-12-21T12:00:00Z";
    if (reason === "format") p.format = "IMAGE";
    if (reason === "platform") p.platform = "facebook";
    if (reason === "age") p.publishedAt = "2026-12-10T12:00:00Z";
    if (reason === "reach") p.metrics.reach = 2;
    if (reason === "missing") p.metrics.interactions = null;
    if (reason === "story") p.format = "STORY";
    if (reason === "invalid") p.metrics.interactions = NaN;
    expect(buildContentBrief(items, "engagement", now).finding).toBeNull();
  });
  it("allows up to two days of age difference only once posts have matured for a week", () => {
    const items = posts().map((p, index) => ({
      ...p,
      publishedAt:
        index === 0 ? "2026-12-12T12:00:00Z" : "2026-12-10T12:00:00Z",
    }));
    expect(buildContentBrief(items, "engagement", now).finding?.post.id).toBe(
      "1",
    );
    const young = posts();
    young[3].publishedAt = "2026-12-13T12:00:00Z";
    expect(buildContentBrief(young, "engagement", now).finding).toBeNull();
  });
  it("does not label an all-zero baseline as infinite growth", () => {
    const items = posts();
    for (const p of items.slice(1)) p.metrics.interactions = 0;
    expect(buildContentBrief(items, "engagement", now).finding).toBeNull();
  });
  it("does not interpret low-distribution or tiny event counts as a winning creative", () => {
    const items = posts();
    items[0].metrics.reach = 100;
    items[0].metrics.interactions = 9;
    expect(buildContentBrief(items, "engagement", now).finding).toBeNull();
  });
  it("uses link clicks for website interest, never all clicks, views or purchases", () => {
    const item = post("1");
    item.metrics.linkClicks = null;
    expect(contentGoalValue(item, "website")).toBeNull();
    const items = posts();
    items[0].metrics.linkClicks = 30;
    expect(buildContentBrief(items, "website", now).finding).toMatchObject({
      value: 3,
      baseline: 1,
    });
    expect(buildContentBrief(items, "website", now).measure).toContain(
      "not enquiries or purchases",
    );
  });
  it("deduplicates pagination overlaps and rejects a three-post sample", () => {
    const items = posts().slice(0, 3);
    expect(
      buildContentBrief([...items, items[0]], "engagement", now),
    ).toMatchObject({ loaded: 3, finding: null });
  });
  it("recommends waiting when no material difference exists", () => {
    const items = posts();
    items[0].metrics.interactions = 21;
    expect(buildContentBrief(items, "engagement", now).next).toContain(
      "No change recommended",
    );
  });
});
it("validates AI creative drafts and rejects malformed or oversized output", () => {
  const plan = {
    hook: "Show the result first",
    caption: "A demonstration to review.",
    steps: ["Show the screen", "Explain one step"],
    callToAction: "Try a sample report",
  };
  expect(parseContentPlan(JSON.stringify(plan))).toEqual(plan);
  expect(
    parseContentPlan("```json\n" + JSON.stringify(plan) + "\n```"),
  ).toEqual(plan);
  expect(
    parseContentPlan(JSON.stringify({ ...plan, guaranteedGrowth: 100 })),
  ).toBeNull();
  expect(
    parseContentPlan(JSON.stringify({ ...plan, caption: "x".repeat(1500) })),
  ).toBeNull();
  expect(parseContentPlan("AI unavailable")).toBeNull();
  const prompt = contentPlanPrompt({
    business: "Reporting tools for agencies",
    goal: "engagement",
    format: "REEL",
    caption: "x".repeat(5000),
  });
  expect(prompt).toContain("No guarantees");
  expect(prompt.length).toBeLessThan(3000);
});
