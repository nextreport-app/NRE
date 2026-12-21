import { randomUUID } from "node:crypto";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import { decryptMetaToken } from "../meta-token-storage";
import { coachRecord, coachScope, coachObservations } from "./coach-store";
import {
  coachReviewWindow,
  coachValue,
  freezeCoachObservation,
  observationSchema,
  type CoachExperiment,
  type CoachObservation,
} from "./coach-journal";
import { ownedSocialProperty, confirmSocialProperty } from "./service";
import { socialGraph, SocialGraphError } from "./graph";
import { normalizeSocialContent, enrichSocialContent } from "./content";
import type { SocialPlatform, SocialContent } from "./model";
import type { HeaderNotification } from "../header-notifications";

export const coachHref = (propertyId: string, platform: string) =>
  `/performance/social?property=${encodeURIComponent(propertyId)}&platform=${platform}#social-content-brief`;

export function capturedPost(
  saved: CoachExperiment,
  json: string | null,
): SocialContent | null {
  if (!json || !saved.publication) return null;
  try {
    const observation = observationSchema.parse(JSON.parse(json));
    const window = coachReviewWindow(saved.plan, saved.publication);
    if (
      observation.id !== saved.publication.post.id ||
      observation.platform !== saved.plan.reference.platform ||
      observation.format !== saved.plan.reference.format ||
      observation.publishedAt !== saved.publication.post.publishedAt ||
      Date.parse(observation.observedAt) < Date.parse(window.due) ||
      Date.parse(observation.observedAt) > Date.parse(window.closes)
    )
      return null;
    return {
      ...observation,
      thumbnail: null,
      topic: "",
      metrics: {
        views: null,
        likes: null,
        comments: null,
        shares: null,
        saves: null,
        clicks: null,
        ...observation.metrics,
      },
    };
  } catch {
    return null;
  }
}

export async function ensureCoachCapture(id: string, saved: CoachExperiment) {
  if (saved.status !== "running" || !saved.publication) return;
  const due = new Date(coachReviewWindow(saved.plan, saved.publication).due);
  await prisma.coachCapture.createMany({
    data: [{ experimentId: id, dueAt: due, nextAttemptAt: due }],
    skipDuplicates: true,
  });
}

/** Only the already linked, server-recorded object may be refreshed. Never follows a user URL. */
export async function fetchCoachPost(
  property: Awaited<ReturnType<typeof ownedSocialProperty>>,
  platform: SocialPlatform,
  post: CoachObservation,
) {
  const token = decryptMetaToken(property.pageToken);
  const fields =
    platform === "facebook"
      ? "id,from{id},message,created_time,permalink_url,status_type,attachments{media_type,type},shares,reactions.limit(0).summary(total_count),comments.limit(0).summary(total_count)"
      : "id,owner{id},caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count";
  const raw = await socialGraph(post.id, { fields }, token);
  const owner = platform === "facebook" ? raw.from : raw.owner;
  const ownerId =
    owner && typeof owner === "object" ? (owner as { id?: string }).id : null;
  if (
    raw.id !== post.id ||
    ownerId !==
      (platform === "facebook" ? property.pageId : property.instagramId)
  )
    throw new ServiceError(
      "The linked post is unavailable for this source.",
      409,
    );
  const item = normalizeSocialContent(raw, platform);
  if (item.format !== post.format || item.publishedAt !== post.publishedAt)
    throw new ServiceError("The linked post changed.", 409);
  return enrichSocialContent(item, token);
}

export function coachReminder(
  saved: CoachExperiment,
  capture: {
    state: string;
    capturedJson: string | null;
    errorCode: string | null;
  },
  propertyId: string,
  account: string,
  now: Date,
): HeaderNotification | null {
  if (saved.status !== "running" || !saved.publication) return null;
  const window = coachReviewWindow(
    saved.plan,
    saved.publication,
    now.getTime(),
  );
  if (window.state === "scheduled") return null;
  const retained = capturedPost(saved, capture.capturedJson);
  return {
    id: `coach:${saved.id}`,
    account,
    title: retained
      ? "Content Coach result ready to review"
      : window.state === "passed"
        ? "Content Coach capture window missed"
        : "Content Coach review window open",
    detail: retained
      ? "A comparable-age measurement is saved. Add your learning and confirm the review."
      : capture.errorCode === "expired" || capture.errorCode === "permission"
        ? "Reconnect Facebook & Instagram so Coach can collect this post’s metrics."
        : window.state === "passed"
          ? "No comparable-age measurement was saved. Review as inconclusive or stop this test."
          : "Coach will try to capture your linked post. You can also update Social Stats manually.",
    href: coachHref(propertyId, saved.plan.reference.platform),
    severity: retained ? "action" : "warning",
    updatedAt: retained?.observedAt ?? window.due,
  };
}

export async function coachNotifications(userId: string, now: Date) {
  const rows = await prisma.performanceExperiment.findMany({
    where: {
      userId,
      provider: "social",
      status: "running",
      property: { connection: { userId } },
      capture: { dueAt: { lte: now } },
    },
    include: { capture: true, property: true },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  return rows.flatMap((row) => {
    try {
      const saved = coachRecord(row),
        platform = saved.plan.reference.platform;
      const current = `coach:${platform}:${platform === "facebook" ? row.property!.pageId : row.property!.instagramId}`;
      if (row.sourceKey !== current) return [];
      const notice = coachReminder(
        saved,
        row.capture ?? {
          state: "waiting",
          capturedJson: null,
          errorCode: null,
        },
        row.propertyId!,
        row.property!.name,
        now,
      );
      return notice ? [notice] : [];
    } catch {
      return [];
    }
  });
}

/** Fair due queue, durable leases, bounded retries, and immutable experiment-specific evidence. */
export async function runCoachCaptures(now = new Date()) {
  const started = Date.now();
  const missing = await prisma.performanceExperiment.findMany({
    where: {
      provider: "social",
      status: "running",
      propertyId: { not: null },
      capture: null,
    },
    take: 30,
    orderBy: { createdAt: "asc" },
  });
  for (const row of missing) {
    let saved: CoachExperiment;
    try {
      saved = coachRecord(row);
      if (!saved.publication) throw Error("Missing publication");
    } catch {
      await prisma.coachCapture.createMany({
        data: [
          {
            experimentId: row.id,
            dueAt: now,
            nextAttemptAt: new Date("9999-01-01T00:00:00Z"),
            state: "blocked",
            errorCode: "invalid",
          },
        ],
        skipDuplicates: true,
      });
      continue;
    }
    await ensureCoachCapture(row.id, saved);
  }
  const jobs = await prisma.coachCapture.findMany({
    where: {
      nextAttemptAt: { lte: now },
      OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
      experiment: { provider: "social", status: "running" },
    },
    orderBy: [{ nextAttemptAt: "asc" }, { experimentId: "asc" }],
    take: 5,
    include: { experiment: true },
  });
  let captured = 0,
    processed = 0;
  for (const job of jobs) {
    if (Date.now() - started > 15000) break;
    const claimId = randomUUID();
    const claim = await prisma.coachCapture.updateMany({
      where: {
        experimentId: job.experimentId,
        updatedAt: job.updatedAt,
        experiment: { status: "running", version: job.experiment.version },
        nextAttemptAt: { lte: now },
        OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
      },
      data: {
        claimId,
        leaseUntil: new Date(Date.now() + 300000),
        attempts: { increment: 1 },
      },
    });
    if (!claim.count) continue;
    processed++;
    let binding: {
      pageId?: string;
      instagramId?: string | null;
      updatedAt?: Date;
      connection: { userId: string; updatedAt?: Date };
    } = { connection: { userId: job.experiment.userId } };
    let freshCaptured = false;
    let state = job.state,
      capturedJson = job.capturedJson,
      errorCode: string | null = null;
    let nextAttemptAt = new Date(now.getTime() + 3600000);
    try {
      const saved = coachRecord(job.experiment),
        platform = saved.plan.reference.platform;
      if (!saved.publication || !job.experiment.propertyId)
        throw new ServiceError("Invalid saved experiment", 409);
      const property = await ownedSocialProperty(
        job.experiment.propertyId,
        job.experiment.userId,
        platform,
      );
      binding = {
        pageId: property.pageId,
        instagramId: property.instagramId,
        updatedAt: property.updatedAt,
        connection: {
          userId: job.experiment.userId,
          updatedAt: property.connection.updatedAt,
        },
      };
      const scope = await coachScope(
        property.id,
        job.experiment.userId,
        platform,
        property,
      );
      if (scope.sourceKey !== job.experiment.sourceKey)
        throw new ServiceError("Source changed", 409);
      const window = coachReviewWindow(
        saved.plan,
        saved.publication,
        now.getTime(),
      );
      let post = capturedPost(saved, capturedJson);
      // Also preserve suitable manual observations before a later dashboard update replaces them.
      if (!post) {
        const [cached] = await coachObservations(property, platform, [
          saved.publication.post.id,
        ]);
        for (const candidate of cached
          ? [
              cached,
              ...(cached.previous ? [{ ...cached, ...cached.previous }] : []),
            ]
          : []) {
          const json = JSON.stringify(freezeCoachObservation(candidate));
          const valid = capturedPost(saved, json);
          if (
            valid &&
            coachValue(freezeCoachObservation(valid), saved.plan.goal) !==
              null &&
            Date.parse(valid.observedAt) <= now.getTime()
          ) {
            capturedJson = json;
            post = valid;
            break;
          }
        }
      }
      if (!post && job.captureEnabled && window.state === "open") {
        const fresh = await fetchCoachPost(
          property,
          platform,
          saved.publication.post,
        );
        await confirmSocialProperty(property);
        const json = JSON.stringify(freezeCoachObservation(fresh));
        if (
          capturedPost(saved, json) &&
          coachValue(freezeCoachObservation(fresh), saved.plan.goal) !== null
        ) {
          capturedJson = json;
          post = fresh;
          freshCaptured = true;
        } else errorCode = "metrics";
      }
      state = post
        ? "captured"
        : window.state === "passed"
          ? "missed"
          : job.captureEnabled
            ? "waiting"
            : "paused";
      if (state === "captured" || state === "missed")
        nextAttemptAt = new Date("9999-01-01T00:00:00Z");
      else if (window.state === "scheduled")
        nextAttemptAt = new Date(window.due);
      else
        nextAttemptAt = new Date(
          Math.min(now.getTime() + 3600000, Date.parse(window.closes) + 1),
        );
      // The email is queued only after the claimed evidence is saved below.
    } catch (error) {
      errorCode =
        error instanceof SocialGraphError
          ? error.kind
          : error instanceof ServiceError
            ? error.status === 403
              ? "account"
              : error.status === 409 || error.status === 404
                ? "source"
                : "unavailable"
            : "unavailable";
      state = "blocked";
      const closes = job.dueAt.getTime() + 86400000;
      if (now.getTime() > closes) {
        state = "missed";
        nextAttemptAt = new Date("9999-01-01T00:00:00Z");
      }
    }
    const committed = await prisma.coachCapture.updateMany({
      where: {
        experimentId: job.experimentId,
        claimId,
        experiment: {
          status: "running",
          version: job.experiment.version,
          sourceKey: job.experiment.sourceKey,
          property: binding,
        },
      },
      data: {
        state,
        capturedJson,
        errorCode,
        nextAttemptAt,
        leaseUntil: null,
        claimId: null,
      },
    });
    if (committed.count && freshCaptured) captured++;
  }
  return { processed, captured };
}
