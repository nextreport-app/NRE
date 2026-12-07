import type { SocialMetric, SocialMode, SocialOverview } from "./model";
export const SOCIAL_METRIC_ORDER = [
  "reach",
  "viewers",
  "views",
  "interactions",
  "linkClicks",
  "visits",
  "actions",
  "likes",
  "comments",
  "shares",
  "saves",
  "newLikes",
];
export function visibleSocialMetrics(
  metrics: SocialMetric[],
  mode: SocialMode,
) {
  return metrics
    .filter((metric) => metric.current[mode]?.value != null)
    .sort((a, b) => {
      const rank = (key: string) => {
        const i = SOCIAL_METRIC_ORDER.indexOf(key);
        return i < 0 ? 100 : i;
      };
      return rank(a.key) - rank(b.key);
    });
}
export function metricStage(key: string) {
  return ["reach", "viewers", "views"].includes(key)
    ? "Discovery"
    : ["visits", "actions", "linkClicks"].includes(key)
      ? "Actions"
      : ["newLikes", "follows"].includes(key)
        ? "Audience"
        : "Engagement";
}
export function socialPulse(data: SocialOverview, mode: SocialMode) {
  const usable = visibleSocialMetrics(data.metrics, mode).filter(
    (metric) => metric.previous[mode]?.value != null,
  );
  const selected = [
    usable.find((m) => ["reach", "viewers", "views"].includes(m.key)),
    usable.find((m) => m.key === "interactions"),
    usable.find((m) => ["linkClicks", "visits", "actions"].includes(m.key)),
  ].filter((m): m is SocialMetric => !!m);
  return selected.map((metric) => {
    const current = metric.current[mode]!.value!,
      previous = metric.previous[mode]!.value!;
    const delta = current - previous;
    return {
      key: metric.key,
      label: metric.label,
      current,
      previous,
      tone: delta > 0 ? "up" : delta < 0 ? "down" : "flat",
      change:
        previous === 0
          ? current === 0
            ? "Unchanged"
            : "New activity"
          : `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${Math.abs(Math.round((delta / previous) * 1000) / 10)}%`,
    };
  });
}
export function socialBrief(data: SocialOverview, mode: SocialMode) {
  const pulse = socialPulse(data, mode),
    discovery = pulse.find((item) =>
      ["reach", "viewers", "views"].includes(item.key),
    ),
    engagement = pulse.find((item) => item.key === "interactions");
  const actionMetric = pulse.find((item) =>
    ["linkClicks", "visits", "actions"].includes(item.key),
  );
  if (
    discovery?.tone === "up" &&
    discovery.previous > 0 &&
    actionMetric?.tone === "down" &&
    actionMetric.previous > 0
  )
    return {
      title: `Visibility is up, but ${actionMetric.label.toLowerCase()} are down`,
      action: "Check the next step offered by your strongest posts.",
    };
  if (
    discovery &&
    engagement &&
    discovery.previous > 0 &&
    engagement.previous > 0
  ) {
    if (discovery.tone === "up" && engagement.tone === "up")
      return {
        title: "Visibility and engagement are growing",
        action: "Compare your strongest posts to find formats worth repeating.",
      };
    if (discovery.tone === "up" && engagement.tone === "down")
      return {
        title: "More visibility, fewer interactions",
        action:
          "Rank recent posts by interactions to see which formats get a response.",
      };
    if (discovery.tone === "down" && engagement.tone === "up")
      return {
        title: "Less visibility, stronger engagement",
        action: "Check the most engaged posts for formats to test again.",
      };
    if (discovery.tone === "down" && engagement.tone === "down")
      return {
        title: "Visibility and engagement have slowed",
        action: "Review your strongest posts before planning the next batch.",
      };
  }
  const metric = pulse.find(
    (item) => item.previous > 0 && item.tone !== "flat",
  );
  return metric
    ? {
        title: `${metric.label} ${metric.tone === "up" ? "increased" : "decreased"} ${metric.change.replace(/^[+−]/, "")}`,
        action:
          "Compare post performance below to see which content stands out.",
      }
    : null;
}
