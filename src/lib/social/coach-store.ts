import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import {
  COACH_PROVIDER,
  coachPlanSchema,
  coachPublicationSchema,
  type CoachExperiment,
} from "./coach-journal";
import type { CoachCapture, PerformanceExperiment } from "@/generated/prisma/client";
import type { SocialPlatform, SocialContent } from "./model";
import { ownedSocialProperty, socialVersion } from "./service";
export async function coachScope(
  propertyId: string,
  userId: string,
  platform: SocialPlatform,
  expected?: { id: string; pageId: string; instagramId: string | null },
) {
  const property = await prisma.socialProperty.findFirst({
    where: { id: propertyId, connection: { userId } },
    select: { id: true, pageId: true, instagramId: true },
  });
  if (!property || (platform === "instagram" && !property.instagramId))
    throw new ServiceError("Page not found", 404);
  if (expected && (property.id !== expected.id || property.pageId !== expected.pageId || property.instagramId !== expected.instagramId))
    throw new ServiceError("This social connection changed. Reload the dashboard.", 409);
  return {
    userId,
    propertyId: property.id,
    provider: COACH_PROVIDER,
    sourceKey: `coach:${platform}:${platform === "instagram" ? property.instagramId : property.pageId}`,
  };
}
export function coachRecord(row: PerformanceExperiment & { capture?: CoachCapture | null }): CoachExperiment {
  const plan = coachPlanSchema.parse(JSON.parse(row.planJson)),
    publication = row.outcomeJson
      ? coachPublicationSchema.parse(JSON.parse(row.outcomeJson))
      : null;
  if (!["planned", "running", "completed", "stopped"].includes(row.status))
    throw new ServiceError("This experiment cannot be read.", 409);
  return {
    automation: row.capture ? { captureEnabled: row.capture.captureEnabled, emailEnabled: row.capture.emailEnabled, dueAt: row.capture.dueAt.toISOString(), state: row.capture.state, capturedAt: (() => { try { return JSON.parse(row.capture!.capturedJson ?? "null")?.observedAt ?? null; } catch { return null; } })(), errorCode: row.capture.errorCode, updatedAt: row.capture.updatedAt.toISOString() } : null,
    id: row.id,
    version: row.version,
    status: row.status as CoachExperiment["status"],
    plan,
    publication,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
export async function coachObservations(
  property: Awaited<ReturnType<typeof ownedSocialProperty>>,
  platform: SocialPlatform,
  ids: string[],
) {
  const rows = await prisma.socialContentObservation.findMany({
    where: {
      propertyId: property.id,
      platform,
      externalId: { in: [...new Set(ids)] },
    },
    take: 100,
  });
  const items: SocialContent[] = [];
  for (const row of rows)
    try {
      const saved = JSON.parse(row.payload);
      if (
        saved.sourceVersion === socialVersion(property) &&
        saved.item?.id === row.externalId &&
        saved.item.platform === platform &&
        saved.item.metrics
      )
        items.push(saved.item);
    } catch {
      /* Unreadable evidence cannot support a journal entry. */
    }
  return items;
}
/** Private, goal-matched memory; prose is context for a draft, never a causal rule. */
export async function recentCoachLessons(
  propertyId: string,
  userId: string,
  platform: SocialPlatform,
  goal: import("./content-brief").ContentGoal,
) {
  const scope = await coachScope(propertyId, userId, platform);
  const rows = await prisma.performanceExperiment.findMany({
    where: { ...scope, status: "completed" },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 20,
  });
  const lessons: string[] = [];
  for (const row of rows) {
    try {
      const saved = coachRecord(row);
      if (saved.plan.goal === goal && saved.publication?.review) {
        lessons.push(
          `Previously tested: ${saved.plan.change.slice(0, 200)}. Recorded outcome: ${saved.publication.review.kind}. Owner's learning (unverified): ${(saved.notes ?? "").slice(0, 300)}. This was observational, not causal proof.`,
        );
      }
    } catch {
      /* A malformed older entry must not become AI context. */
    }
    if (lessons.length === 3) break;
  }
  return lessons;
}
