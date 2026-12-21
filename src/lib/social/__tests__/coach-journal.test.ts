import { expect, it } from "vitest";
import {
  assessCoachExperiment,
  coachReviewDue,
  coachReviewWindow,
  coachPlanSchema,
  freezeCoachObservation,
} from "../coach-journal";
import { coachPlan, publication, publishedPost } from "./coach-fixture";
const now = Date.parse("2026-12-26T12:00:00Z");
it("uses a frozen peer median and post-relative observation age", () => {
  expect(coachReviewDue(coachPlan, publication)).toBe(
    "2026-12-26T11:00:00.000Z",
  );
  expect(
    assessCoachExperiment(coachPlan, publication, publishedPost, now),
  ).toMatchObject({
    kind: "higher",
    baseline: 2,
    value: 4,
    relativeDifference: 100,
  });
  expect(coachPlan.peers[0].metrics.interactions).toBe(20);
});
it("does not review before the test reaches baseline age", () => {
  expect(
    assessCoachExperiment(
      coachPlan,
      publication,
      publishedPost,
      Date.parse("2026-12-22T12:00Z"),
    ).kind,
  ).toBe("waiting");
});
it("does not use a much older lifetime total as proof of improvement", () => {
  const post = {
    ...publishedPost,
    observedAt: "2026-12-30T12:00:00.000Z",
    metrics: { ...publishedPost.metrics, interactions: 9999 },
  };
  expect(
    assessCoachExperiment(
      coachPlan,
      publication,
      post,
      Date.parse(post.observedAt),
    ),
  ).toMatchObject({ kind: "inconclusive", value: null });
});
it("can use a retained historical observation at the correct age", () => {
  const post = {
    ...publishedPost,
    observedAt: "2026-12-30T12:00:00.000Z",
    metrics: { ...publishedPost.metrics, interactions: 9999 },
    previous: {
      observedAt: publishedPost.observedAt,
      metrics: publishedPost.metrics,
    },
  };
  expect(
    assessCoachExperiment(
      coachPlan,
      publication,
      post,
      Date.parse(post.observedAt),
    ),
  ).toMatchObject({ kind: "higher", value: 4 });
});
it("keeps unknown or changed promotion context inconclusive", () => {
  for (const promotion of ["unknown", "promoted"] as const)
    expect(
      assessCoachExperiment(
        coachPlan,
        { ...publication, promotion },
        publishedPost,
        now,
      ),
    ).toMatchObject({ kind: "inconclusive", relativeDifference: null });
});
it("keeps missing metrics, low exposure and weak event samples inconclusive", () => {
  for (const metrics of [
    { ...publishedPost.metrics, reach: 2 },
    { ...publishedPost.metrics, interactions: null },
    { ...publishedPost.metrics, interactions: 3 },
  ])
    expect(
      assessCoachExperiment(
        coachPlan,
        publication,
        { ...publishedPost, metrics },
        now,
      ).kind,
    ).toBe("inconclusive");
});
it("never falls back from link clicks to all post clicks or claims purchases", () => {
  expect(
    assessCoachExperiment(
      { ...coachPlan, goal: "website" },
      publication,
      {
        ...publishedPost,
        metrics: { ...publishedPost.metrics, linkClicks: null, clicks: 9999 },
      },
      now,
    ),
  ).toMatchObject({ kind: "inconclusive", value: null });
});
it("keeps mismatched post identity and future observations out of the comparison", () => {
  expect(
    assessCoachExperiment(
      coachPlan,
      publication,
      { ...publishedPost, id: "foreign" },
      now,
    ).kind,
  ).toBe("inconclusive");
  expect(
    assessCoachExperiment(
      coachPlan,
      publication,
      { ...publishedPost, observedAt: "2027-01-01T12:00:00.000Z" },
      now,
    ).kind,
  ).toBe("waiting");
});
it("validates saved schemas and freezes only bounded evidence", () => {
  expect(
    coachPlanSchema.safeParse({ ...coachPlan, goal: "purchases" }).success,
  ).toBe(false);
  expect(
    freezeCoachObservation({ ...publishedPost, caption: "x".repeat(1000) })
      .caption.length,
  ).toBe(280);
  expect(() =>
    freezeCoachObservation({
      ...publishedPost,
      metrics: { ...publishedPost.metrics, reach: Infinity },
    }),
  ).toThrow();
});

it("supports goal-specific positive, lower and similar observations without inventing outcomes", () => {
  expect(
    assessCoachExperiment(
      { ...coachPlan, goal: "website" },
      publication,
      {
        ...publishedPost,
        metrics: { ...publishedPost.metrics, linkClicks: 20 },
      },
      now,
    ),
  ).toMatchObject({ kind: "higher", baseline: 1, value: 2 });
  expect(
    assessCoachExperiment(
      { ...coachPlan, goal: "discovery" },
      publication,
      { ...publishedPost, metrics: { ...publishedPost.metrics, reach: 2000 } },
      now,
    ),
  ).toMatchObject({ kind: "higher", baseline: 1000, value: 2000 });
  expect(
    assessCoachExperiment(
      coachPlan,
      publication,
      {
        ...publishedPost,
        metrics: { ...publishedPost.metrics, interactions: 10 },
      },
      now,
    ).kind,
  ).toBe("lower");
  expect(
    assessCoachExperiment(
      coachPlan,
      publication,
      {
        ...publishedPost,
        metrics: { ...publishedPost.metrics, interactions: 20 },
      },
      now,
    ).kind,
  ).toBe("similar");
  expect(assessCoachExperiment(coachPlan, publication, null, now).kind).toBe(
    "waiting",
  );
});

it("separates waiting, the capture window and later review of retained observations",()=>{
  const due=Date.parse(coachReviewDue(coachPlan,publication));
  expect(coachReviewWindow(coachPlan,publication,due-1).state).toBe("scheduled");
  expect(coachReviewWindow(coachPlan,publication,due).state).toBe("open");
  expect(coachReviewWindow(coachPlan,publication,due+86400000).state).toBe("open");
  expect(coachReviewWindow(coachPlan,publication,due+86400001)).toMatchObject({state:"passed",closes:"2026-12-27T11:00:00.000Z"});
  expect(assessCoachExperiment(coachPlan,publication,publishedPost,due+86400001).kind).toBe("higher");
});
