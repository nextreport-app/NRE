import type { SocialContent } from "./model";

export type ContentGoal = "discovery" | "engagement" | "website";
export const CONTENT_GOALS: Record<
  ContentGoal,
  { label: string; metric: string; measure: string }
> = {
  discovery: {
    label: "Reach more people",
    metric: "reported reach / viewers",
    measure: "Compare reported reach or viewers after the same amount of time.",
  },
  engagement: {
    label: "Earn more interactions",
    metric: "interactions per 100 reached",
    measure:
      "Compare interactions per 100 reached, alongside total reach and interactions.",
  },
  website: {
    label: "Encourage website interest",
    metric: "link clicks per 100 reached",
    measure:
      "Compare link clicks per 100 reached. Clicks are a proxy for interest, not enquiries or purchases.",
  },
};
const finite = (n: number | null | undefined): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0;
export function contentGoalValue(
  post: Pick<SocialContent, "metrics">,
  goal: ContentGoal,
): number | null {
  const reach = post.metrics.reach;
  if (!finite(reach) || reach < 100) return null;
  if (goal === "discovery") return reach;
  const events =
    goal === "website" ? post.metrics.linkClicks : post.metrics.interactions;
  return finite(events) ? (events / reach) * 100 : null;
}
export interface ContentFinding {
  post: SocialContent;
  peers: SocialContent[];
  value: number;
  baseline: number;
  relativeDifference: number;
  ageHours: number;
}
export interface ContentBrief {
  loaded: number;
  eligible: number;
  finding: ContentFinding | null;
  next: string;
  measure: string;
}
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b),
    middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};
/** Descriptive screening of loaded lifetime observations; never a causal or significance test. */
export function buildContentBrief(
  items: SocialContent[],
  goal: ContentGoal,
  now = Date.now(),
): ContentBrief {
  const unique = [
    ...new Map(
      items.map((item) => [`${item.platform}:${item.id}`, item]),
    ).values(),
  ];
  const age = (item: SocialContent) =>
    (Date.parse(item.observedAt) - Date.parse(item.publishedAt)) / 3600000;
  const eligible = unique.filter((item) => {
    const hours = age(item),
      freshness = now - Date.parse(item.observedAt);
    return (
      ["IMAGE", "VIDEO", "REEL", "CAROUSEL", "TEXT"].includes(item.format) &&
      Number.isFinite(hours) &&
      hours >= 72 &&
      hours <= 720 &&
      freshness >= 0 &&
      freshness <= 86400000 &&
      contentGoalValue(item, goal) !== null
    );
  });
  const findings: ContentFinding[] = [];
  for (const post of eligible) {
    const peers = eligible.filter(
      (other) =>
        other.id !== post.id &&
        other.platform === post.platform &&
        other.format === post.format &&
        Math.abs(age(post) - age(other)) <=
          (Math.min(age(post), age(other)) >= 168 ? 48 : 24),
    );
    if (peers.length < 3) continue;
    const value = contentGoalValue(post, goal)!,
      baseline = median(peers.map((peer) => contentGoalValue(peer, goal)!));
    const events =
      goal === "website" ? post.metrics.linkClicks : post.metrics.interactions;
    // Practical screening floors, not statistical confidence intervals.
    if (
      baseline <= 0 ||
      value / baseline < 1.2 ||
      (goal === "discovery"
        ? value - baseline < 100
        : !finite(events) ||
          events < (goal === "website" ? 5 : 10) ||
          value - baseline < (goal === "website" ? 0.5 : 1))
    )
      continue;
    findings.push({
      post,
      peers,
      value,
      baseline,
      relativeDifference: (value / baseline - 1) * 100,
      ageHours: age(post),
    });
  }
  findings.sort(
    (a, b) =>
      b.peers.length - a.peers.length ||
      b.relativeDifference - a.relativeDifference ||
      a.post.id.localeCompare(b.post.id),
  );
  const finding = findings[0] ?? null;
  return {
    loaded: unique.length,
    eligible: eligible.length,
    finding,
    next: finding
      ? "Choose one element to repeat from the stronger post: its opening, demonstration, or call to action. Keep the format, audience intent and promotion budget as similar as practical. Change one thing at a time."
      : "No change recommended from this sample. Load more posts or collect more observations before choosing a winner. Look for at least four posts of the same format, at similar ages, with measured reach of at least 100 each.",
    measure: CONTENT_GOALS[goal].measure,
  };
}
