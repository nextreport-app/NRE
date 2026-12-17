import type { SocialContent } from "../model";
import {
  freezeCoachObservation,
  type CoachPlan,
  type CoachPublication,
} from "../coach-journal";
export const referencePosts: SocialContent[] = ["1", "2", "3", "4"].map(
  (id) => ({
    id,
    platform: "instagram",
    format: "REEL",
    caption: `Post ${id}`,
    permalink: `https://www.instagram.com/p/${id}/`,
    thumbnail: null,
    topic: "",
    publishedAt: "2026-12-15T12:00:00.000Z",
    observedAt: "2026-12-20T11:00:00.000Z",
    metrics: {
      reach: 1000,
      views: 2000,
      likes: 10,
      comments: 10,
      shares: 0,
      saves: 0,
      clicks: 50,
      linkClicks: 10,
      interactions: id === "1" ? 80 : 20,
    },
  }),
);
export const coachPlan: CoachPlan = {
  schemaVersion: 1,
  requestKey: "a".repeat(64),
  goal: "engagement",
  business: "Reporting software for small agencies",
  change: "Show the finished report before explaining the steps",
  promotion: "unpromoted",
  draft: {
    hook: "Start with the result",
    caption: "A sample report to review",
    steps: ["Show the report", "Show one import step"],
    callToAction: "Try the sample",
  },
  reference: freezeCoachObservation(referencePosts[0]),
  peers: referencePosts.slice(1).map(freezeCoachObservation),
};
export const publishedPost: SocialContent = {
  ...referencePosts[0],
  id: "5",
  publishedAt: "2026-12-21T12:00:00.000Z",
  observedAt: "2026-12-26T12:00:00.000Z",
  metrics: { ...referencePosts[0].metrics, interactions: 40 },
};
export const publication: CoachPublication = {
  schemaVersion: 1,
  post: freezeCoachObservation(publishedPost),
  promotion: "unpromoted",
  review: null,
};
