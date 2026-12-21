import { prisma } from "../prisma";
import { getSubscriptionStatus } from "../subscription";
import { coachRecord } from "./coach-store";
import { capturedPost, coachReminder } from "./coach-capture";
import { coachReviewWindow } from "./coach-journal";

/** Revalidated before each email attempt, including retries after stop/disconnect/opt-out. */
export async function coachEmailIntent(id: string, now: Date) {
  const row = await prisma.performanceExperiment.findUnique({
    where: { id },
    include: {
      capture: true,
      property: { include: { connection: { include: { user: true } } } },
    },
  });
  if (
    !row?.capture?.emailEnabled ||
    row.provider !== "social" ||
    row.status !== "running" ||
    !row.property
  )
    return null;
  const user = row.property.connection.user;
  if (
    row.userId !== user.id ||
    !user.email ||
    !user.emailVerified ||
    getSubscriptionStatus(user).isBlocked
  )
    return null;
  try {
    const saved = coachRecord(row),
      platform = saved.plan.reference.platform;
    const expected = `coach:${platform}:${platform === "facebook" ? row.property.pageId : row.property.instagramId}`;
    if (row.sourceKey !== expected || !saved.publication) return null;
    const notice = coachReminder(
      saved,
      row.capture,
      row.propertyId!,
      row.property.name,
      now,
    );
    if (!notice) return null;
    const stage = capturedPost(saved, row.capture.capturedJson)
      ? "ready"
      : coachReviewWindow(saved.plan, saved.publication, now.getTime())
            .state === "passed"
        ? "missed"
        : "window";
    // A bounded useful reminder period, never an endless recurring email.
    if (now.getTime() > row.capture.dueAt.getTime() + 7 * 86400000) return null;
    return {
      key: `coach:${row.id}:${stage}`,
      userId: user.id,
      to: user.email,
      notice,
    };
  } catch {
    return null;
  }
}
