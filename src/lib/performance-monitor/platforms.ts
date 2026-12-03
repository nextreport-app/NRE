import type { AnalysisBucket } from "./analysis";
export const visiblePlatform = (platform: string) =>
  ["facebook", "instagram", "threads", "audience_network"].includes(platform);
export const visiblePlacement = (row: AnalysisBucket) =>
  (row.platform === "facebook" &&
    ["feed", "story", "facebook_stories", "facebook_reels"].includes(
      row.placement,
    )) ||
  (row.platform === "instagram" &&
    [
      "feed",
      "stream",
      "story",
      "instagram_stories",
      "reels",
      "instagram_reels",
    ].includes(row.placement));
export const platformName = (value: string) =>
  ({
    facebook: "Facebook",
    instagram: "Instagram",
    threads: "Threads",
    audience_network: "Audience Network",
  })[value] ?? value;
export const placementName = (row: AnalysisBucket) =>
  `${platformName(row.platform)} · ${["feed", "stream"].includes(row.placement) ? "Feed" : ["story", "facebook_stories", "instagram_stories"].includes(row.placement) ? "Stories" : "Reels"}`;
