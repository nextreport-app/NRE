import { z } from "zod";
import { contentGoalValue, type ContentGoal } from "./content-brief";
import { contentPlanSchema } from "./content-plan";
import type { SocialContent } from "./model";
// The table permits social records; the source namespace isolates this schema from CRM experiments.
export const COACH_PROVIDER = "social";
export const coachPlatform = z.enum(["facebook", "instagram"]);
export const promotionSchema = z.enum(["unknown", "unpromoted", "promoted"]);
const count = z.number().finite().nonnegative().nullable();
export const observationSchema = z
  .object({
    id: z.string().min(1).max(100),
    platform: coachPlatform,
    format: z.enum([
      "IMAGE",
      "VIDEO",
      "REEL",
      "CAROUSEL",
      "STORY",
      "TEXT",
      "OTHER",
    ]),
    caption: z.string().max(280),
    permalink: z.string().url().startsWith("https://").nullable(),
    publishedAt: z.string().datetime({ offset: true }),
    observedAt: z.string().datetime({ offset: true }),
    metrics: z.object({ reach: count, interactions: count, linkClicks: count }),
  })
  .strict();
export type CoachObservation = z.infer<typeof observationSchema>;
export const coachPlanSchema = z
  .object({
    schemaVersion: z.literal(1),
    requestKey: z.string().length(64),
    goal: z.enum(["discovery", "engagement", "website"]),
    business: z.string().trim().min(10).max(1000),
    change: z.string().trim().min(8).max(1000),
    draft: contentPlanSchema.nullable(),
    promotion: promotionSchema,
    reference: observationSchema,
    peers: z.array(observationSchema).min(3).max(99),
  })
  .strict();
export type CoachPlan = z.infer<typeof coachPlanSchema>;
export const coachPublicationSchema = z
  .object({
    schemaVersion: z.literal(1),
    post: observationSchema,
    promotion: promotionSchema,
    review: z
      .object({
        kind: z.enum(["higher", "lower", "similar", "inconclusive"]),
        reason: z.string(),
        baseline: count,
        value: count,
        relativeDifference: z.number().finite().nullable(),
        observation: observationSchema.nullable(),
      })
      .nullable(),
  })
  .strict();
export type CoachPublication = z.infer<typeof coachPublicationSchema>;
export interface CoachExperiment {
  automation?: { captureEnabled: boolean; emailEnabled: boolean; dueAt: string; state: string; capturedAt: string | null; errorCode: string | null; updatedAt: string } | null;
  id: string;
  version: number;
  status: "planned" | "running" | "completed" | "stopped";
  plan: CoachPlan;
  publication: CoachPublication | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}
export function freezeCoachObservation(post: SocialContent): CoachObservation {
  return observationSchema.parse({
    id: post.id,
    platform: post.platform,
    format: post.format,
    caption: post.caption.slice(0, 280),
    permalink: post.permalink,
    publishedAt: post.publishedAt,
    observedAt: post.observedAt,
    metrics: {
      reach: post.metrics.reach,
      interactions: post.metrics.interactions,
      linkClicks: post.metrics.linkClicks ?? null,
    },
  });
}
export function coachValue(post: CoachObservation, goal: ContentGoal) {
  return contentGoalValue(
    {
      metrics: {
        views: null,
        likes: null,
        comments: null,
        shares: null,
        saves: null,
        clicks: null,
        ...post.metrics,
      },
    },
    goal,
  );
}
export const coachAge = (post: CoachObservation) =>
  (Date.parse(post.observedAt) - Date.parse(post.publishedAt)) / 3600000;
export function coachReviewDue(
  plan: CoachPlan,
  publication: CoachPublication,
): string {
  return new Date(
    Date.parse(publication.post.publishedAt) +
      coachAge(plan.reference) * 3600000,
  ).toISOString();
}
/** Time to collect evidence, not a claim that a result is already measurable. */
export function coachReviewWindow(plan: CoachPlan, publication: CoachPublication, now = Date.now()) {
  const due = coachReviewDue(plan, publication);
  const closes = new Date(Date.parse(due) + 86400000).toISOString();
  return {
    due, closes,
    state: now < Date.parse(due) ? "scheduled" as const
      : now <= Date.parse(closes) ? "open" as const : "passed" as const,
  };
}

export function assessCoachExperiment(
  plan: CoachPlan,
  publication: CoachPublication,
  post: SocialContent | null,
  now = Date.now(),
) {
  const values = plan.peers
    .map((p) => coachValue(p, plan.goal))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2),
    baseline = values.length
      ? values.length % 2
        ? values[mid]
        : (values[mid - 1] + values[mid]) / 2
      : null;
  const base = {
    baseline,
    value: null as number | null,
    relativeDifference: null as number | null,
    observation: null as CoachObservation | null,
  };
  const target = coachAge(plan.reference),
    due = Date.parse(coachReviewDue(plan, publication));
  if (now < due)
    return {
      ...base,
      kind: "waiting" as const,
      reason:
        "The published post has not reached the baseline observation age. Return after the review time.",
    };
  if (!post)
    return {
      ...base,
      kind:
        now <= due + 86400000
          ? ("waiting" as const)
          : ("inconclusive" as const),
      reason:
        now <= due + 86400000
          ? "Refresh Social Stats and load the linked post to collect its review observation."
          : "A comparable-age observation was not captured. No performance conclusion can be drawn.",
    };
  if (
    post.id !== publication.post.id ||
    post.platform !== plan.reference.platform ||
    post.format !== plan.reference.format ||
    post.publishedAt !== publication.post.publishedAt
  )
    return {
      ...base,
      kind: "inconclusive" as const,
      reason:
        "A matching observation is unavailable. No performance conclusion can be drawn.",
    };
  const options = [
    post,
    ...(post.previous
      ? [
          {
            ...post,
            observedAt: post.previous.observedAt,
            metrics: post.previous.metrics,
          },
        ]
      : []),
  ]
    .filter((item) => {
      const age =
        (Date.parse(item.observedAt) - Date.parse(item.publishedAt)) / 3600000;
      return (
        Date.parse(item.observedAt) <= now &&
        age >= target &&
        age <= target + 24
      );
    })
    .sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
  if (!options.length)
    return {
      ...base,
      kind:
        now <= due + 86400000
          ? ("waiting" as const)
          : ("inconclusive" as const),
      reason:
        now <= due + 86400000
          ? "Refresh Social Stats to collect a same-age observation, then try again."
          : "The comparable-age window was missed. Later lifetime totals cannot establish whether this experiment helped.",
    };
  const observation = freezeCoachObservation(options[0]),
    value = coachValue(observation, plan.goal),
    result = { ...base, observation, value };
  if (
    plan.promotion === "unknown" ||
    publication.promotion === "unknown" ||
    plan.promotion !== publication.promotion
  )
    return {
      ...result,
      kind: "inconclusive" as const,
      reason:
        "Promotion context is unknown or changed. These recorded totals are not a controlled comparison.",
    };
  const events =
    plan.goal === "website"
      ? observation.metrics.linkClicks
      : observation.metrics.interactions;
  const baselineEvents = plan.peers.reduce(
    (sum, p) =>
      sum +
      (plan.goal === "website"
        ? (p.metrics.linkClicks ?? 0)
        : (p.metrics.interactions ?? 0)),
    0,
  );
  if (
    value === null ||
    baseline === null ||
    baseline <= 0 ||
    (plan.goal !== "discovery" &&
      (events === null ||
        events < (plan.goal === "website" ? 5 : 10) ||
        baselineEvents < (plan.goal === "website" ? 15 : 30)))
  )
    return {
      ...result,
      kind: "inconclusive" as const,
      reason:
        "Reach, events or the baseline are too limited to support a useful comparison. Missing values are not zero.",
    };
  const relativeDifference = (value / baseline - 1) * 100;
  return {
    ...result,
    relativeDifference,
    kind:
      relativeDifference >= 10
        ? ("higher" as const)
        : relativeDifference <= -10
          ? ("lower" as const)
          : ("similar" as const),
    reason:
      "Observed at a comparable age against the frozen peer median. The 10% screening band is descriptive, not statistical significance or proof that the change caused the result. Promotion context is user-reported.",
  };
}
