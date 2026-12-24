import { oauthAppOrigin } from "@/lib/app-base-url";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ServiceError } from "@/lib/service-error";
import { apiErrorResponse } from "@/lib/api-error";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import {
  readPerformanceSnapshot,
  isPerformanceFresh,
} from "@/lib/performance-monitor/facts";
import { investigate } from "@/lib/investigations/analysis";
import {
  createInvestigationSchema,
  reviewInvestigationSchema,
  localDay,
  periodDays,
  reviewPeriod,
  assessReview,
  type SavedBaseline,
} from "@/lib/investigations/model";
import type {
  Prisma,
  PerformanceInvestigation,
} from "@/generated/prisma/client";
const headers = { "Cache-Control": "private, no-store" };
type Context = { params: Promise<{ id: string }> };
function present(row: PerformanceInvestigation) {
  return {
    id: row.id,
    status: row.status,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    baseline: JSON.parse(row.baselineJson),
    review: row.reviewJson ? JSON.parse(row.reviewJson) : null,
  };
}
function freshSnapshot(snapshot: Parameters<typeof isPerformanceFresh>[0]) {
  try {
    return isPerformanceFresh(snapshot);
  } catch {
    return false;
  }
}
function evidenceFor(...args: Parameters<typeof investigate>) {
  try {
    return investigate(...args);
  } catch {
    throw new ServiceError(
      "The campaign scope changed. Reload the dashboard and review the selected campaigns.",
      409,
    );
  }
}
async function owned(
  db: Pick<Prisma.TransactionClient, "client">,
  id: string,
  userId: string,
  sourceKey: string,
) {
  const client = await db.client.findFirst({ where: { id, userId } });
  if (!client) throw new ServiceError("Not found", 404);
  if (!sourceKey || client.metaAdAccountId?.replace(/^act_/, "") !== sourceKey)
    throw new ServiceError(
      "The connected account changed. Reload this dashboard.",
      409,
    );
  return client;
}
export async function GET(req: Request, context: Context) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  try {
    const { id } = await context.params,
      url = new URL(req.url),
      sourceKey = url.searchParams.get("sourceKey") ?? "";
    await owned(prisma, id, session.user.id, sourceKey);
    const where = { userId: session.user.id, clientId: id, sourceKey },
      cursor = url.searchParams.get("cursor");
    if (
      cursor &&
      !(await prisma.performanceInvestigation.findFirst({
        where: { ...where, id: cursor },
      }))
    )
      throw new ServiceError("History page not found", 404);
    const rows = await prisma.performanceInvestigation.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 31,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return NextResponse.json(
      {
        entries: rows.slice(0, 30).map(present),
        nextCursor: rows.length > 30 ? rows[29].id : null,
      },
      { headers },
    );
  } catch (e) {
    return apiErrorResponse(e, "investigations:list");
  }
}
async function write(req: Request, context: Context, review: boolean) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  try {
    if (
      req.headers.get("origin") &&
      req.headers.get("origin") !== oauthAppOrigin(req.url)
    )
      throw new ServiceError("Invalid origin", 403);
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      throw new ServiceError("Send JSON data.", 415);
    if (Number(req.headers.get("content-length") ?? 0) > 20000)
      throw new ServiceError("This decision is too long.", 413);
    const body = await req.json().catch(() => null),
      parsed = review
        ? reviewInvestigationSchema.safeParse(body)
        : createInvestigationSchema.safeParse(body);
    if (!parsed.success)
      throw new ServiceError(
        parsed.error.issues[0]?.message ?? "Check this decision.",
      );
    const limited = await enforceRateLimit(
      "investigation-write",
      session.user.id,
      20,
      60,
    );
    if (limited) return limited;
    const { id } = await context.params,
      userId = session.user.id;
    const entry = await prisma.$transaction(async (tx) => {
      // Keep the source binding and snapshot stable until evidence is saved.
      await tx.$queryRaw`SELECT "id" FROM "Client" WHERE "id" = ${id} AND "userId" = ${userId} FOR SHARE`;
      const client = await owned(tx, id, userId, parsed.data.sourceKey),
        sourceKey = parsed.data.sourceKey;
      const snapshot = readPerformanceSnapshot(
        client.performanceMonitorSnapshot,
        client,
      );
      if (
        !snapshot?.facts ||
        !freshSnapshot(snapshot) ||
        snapshot.checkedAt !== parsed.data.checkedAt ||
        (client.performanceMonitorLeaseUntil &&
          client.performanceMonitorLeaseUntil > new Date())
      )
        throw new ServiceError(
          "The comparison changed or is updating. Update the dashboard and retry.",
          409,
        );
      const scope = { userId, clientId: id, sourceKey },
        today = localDay(client.timezone);
      if (snapshot.facts.periodA.endIso >= today)
        throw new ServiceError(
          "Use completed days for this investigation.",
          409,
        );
      if (!review) {
        const value = createInvestigationSchema.parse(body),
          evidence = evidenceFor(
            snapshot.facts,
            value.outcome,
            value.campaignIds,
          );
        if (
          !evidence.complete ||
          evidence.current === null ||
          evidence.current <= 0 ||
          (value.decision.success === "lower-cost" && !evidence.cost)
        )
          throw new ServiceError(
            "Resolve missing counts and use a non-zero baseline before recording a measurable decision.",
            409,
          );
        const existing = await tx.performanceInvestigation.findFirst({
          where: { id: value.id },
        });
        if (existing) {
          const b = JSON.parse(existing.baselineJson) as SavedBaseline;
          if (
            existing.userId !== userId ||
            existing.clientId !== id ||
            existing.sourceKey !== sourceKey
          )
            throw new ServiceError("Not found", 404);
          if (
            b.checkedAt !== value.checkedAt ||
            b.evidence.outcome !== value.outcome ||
            JSON.stringify(b.campaignIds) !==
              JSON.stringify(value.campaignIds) ||
            JSON.stringify(b.decision) !== JSON.stringify(value.decision) ||
            (value.reviewDays !== undefined && periodDays(b.reviewPeriod) !== value.reviewDays) ||
            (b.reminderEnabled ?? true) !== (value.reminderEnabled ?? true)
          )
            throw new ServiceError(
              "This decision was already saved with different details.",
              409,
            );
          return existing;
        }
        const baseline: SavedBaseline = {
          evidence,
          checkedAt: snapshot.checkedAt,
          campaignIds: value.campaignIds,
          currency: client.currency,
          timezone: client.timezone,
          actionDate: today,
          reviewPeriod: reviewPeriod(today, value.reviewDays ?? periodDays(evidence.period)),
          reminderEnabled: value.reminderEnabled ?? true,
          decision: value.decision,
        };
        await tx.performanceInvestigation.createMany({
          data: [
            { id: value.id, ...scope, baselineJson: JSON.stringify(baseline) },
          ],
          skipDuplicates: true,
        });
        const row = await tx.performanceInvestigation.findFirst({
          where: { id: value.id, ...scope },
        });
        if (!row)
          throw new ServiceError("Decision could not be saved. Retry.", 409);
        const saved = JSON.parse(row.baselineJson) as SavedBaseline;
        if (JSON.stringify(saved) !== JSON.stringify(baseline))
          throw new ServiceError(
            "This decision was already saved with different details.",
            409,
          );
        return row;
      }
      const value = reviewInvestigationSchema.parse(body),
        row = await tx.performanceInvestigation.findFirst({
          where: { id: value.id, ...scope },
        });
      if (!row) throw new ServiceError("Not found", 404);
      if (row.version !== value.version || row.status !== "observing")
        throw new ServiceError(
          "This decision has already been reviewed. Reload the journal.",
          409,
        );
      const baseline = JSON.parse(row.baselineJson) as SavedBaseline;
      if (
        baseline.currency !== client.currency ||
        baseline.timezone !== client.timezone
      )
        throw new ServiceError(
          "Currency or timezone changed. These windows cannot be compared.",
          409,
        );
      if (today <= baseline.reviewPeriod.endIso)
        throw new ServiceError(
          `Wait for the complete review window through ${baseline.reviewPeriod.endIso}.`,
          409,
        );
      const period = snapshot.facts.periodA;
      if (
        period.startIso !== baseline.reviewPeriod.startIso ||
        period.endIso !== baseline.reviewPeriod.endIso
      )
        throw new ServiceError(
          `Apply ${baseline.reviewPeriod.startIso} to ${baseline.reviewPeriod.endIso} in the dashboard before reviewing.`,
          409,
        );
      const evidence = evidenceFor(
        snapshot.facts,
        baseline.evidence.outcome,
        baseline.campaignIds,
      );
      if (!evidence.complete)
        throw new ServiceError(
          "Review counts are incomplete. Update the source before finalizing.",
          409,
        );
      const reviewData = {
        evidence,
        checkedAt: snapshot.checkedAt,
        learning: value.learning,
        assessment: assessReview(
          baseline.evidence,
          evidence,
          baseline.decision,
        ),
      };
      const updated = await tx.performanceInvestigation.updateMany({
        where: {
          id: value.id,
          ...scope,
          status: "observing",
          version: value.version,
        },
        data: {
          reviewJson: JSON.stringify(reviewData),
          status: "reviewed",
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1)
        throw new ServiceError(
          "This review changed in another tab. Reload the journal.",
          409,
        );
      return {
        ...row,
        reviewJson: JSON.stringify(reviewData),
        status: "reviewed",
        version: row.version + 1,
      };
    });
    return NextResponse.json({ entry: present(entry) }, { headers });
  } catch (e) {
    return apiErrorResponse(
      e,
      review ? "investigations:review" : "investigations:create",
    );
  }
}
export async function POST(req: Request, context: Context) {
  return write(req, context, false);
}
export async function PATCH(req: Request, context: Context) {
  return write(req, context, true);
}
