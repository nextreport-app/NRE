import { oauthAppOrigin } from "@/lib/app-base-url";
import { capturedPost, ensureCoachCapture } from "@/lib/social/coach-capture";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { ServiceError } from "@/lib/service-error";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { ownedSocialProperty } from "@/lib/social/service";
import { buildContentBrief } from "@/lib/social/content-brief";
import { contentPlanSchema } from "@/lib/social/content-plan";
import {
  coachScope,
  coachRecord,
  coachObservations,
} from "@/lib/social/coach-store";
import {
  coachPlatform,
  promotionSchema,
  freezeCoachObservation,
  assessCoachExperiment,
  type CoachPlan,
  type CoachPublication,
  type CoachExperiment,
} from "@/lib/social/coach-journal";
const headers = { "Cache-Control": "private, no-store" };
const externalId = z
  .string()
  .regex(/^\d+(?:_\d+)?$/)
  .max(100);
const create = z
  .object({
    id: z.string().uuid(),
    platform: coachPlatform,
    goal: z.enum(["discovery", "engagement", "website"]),
    business: z.string().trim().min(10).max(1000),
    change: z.string().trim().min(8).max(1000),
    promotion: promotionSchema,
    draft: contentPlanSchema.nullable(),
    referenceId: externalId,
    contentIds: z.array(externalId).min(4).max(100),
  })
  .strict();
const patch = z.discriminatedUnion("action", [
  z.object({ id: z.string().uuid(), version: z.number().int().positive(), platform: coachPlatform,
    action: z.literal("automation"), captureEnabled: z.boolean(), emailEnabled: z.boolean() }).strict(),
  z
    .object({
      id: z.string().uuid(),
      version: z.number().int().positive(),
      platform: coachPlatform,
      action: z.literal("publish"),
      postId: externalId,
      promotion: promotionSchema,
    })
    .strict(),
  z
    .object({
      id: z.string().uuid(),
      version: z.number().int().positive(),
      platform: coachPlatform,
      action: z.literal("review"),
      notes: z.string().trim().min(10).max(2000),
    })
    .strict(),
  z
    .object({
      id: z.string().uuid(),
      version: z.number().int().positive(),
      platform: coachPlatform,
      action: z.literal("stop"),
      notes: z.string().trim().min(5).max(2000),
    })
    .strict(),
]);
type Context = { params: Promise<{ id: string }> };
function origin(req: Request) {
  if (
    req.headers.get("origin") &&
    req.headers.get("origin") !== oauthAppOrigin(req.url)
  )
    throw new ServiceError("Invalid origin", 403);
}
function failure(error: unknown) {
  const response = apiErrorResponse(error, "social:coach-journal");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export async function GET(req: Request, { params }: Context) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  try {
    const url = new URL(req.url),
      platform = coachPlatform.safeParse(url.searchParams.get("platform"));
    if (!platform.success)
      throw new ServiceError("Choose Facebook or Instagram.");
    const scope = await coachScope(
        (await params).id,
        session.user.id,
        platform.data,
      ),
      cursor = url.searchParams.get("cursor");
    if (cursor && !z.string().uuid().safeParse(cursor).success) throw new ServiceError("Invalid history cursor.");
    if (
      cursor &&
      !(await prisma.performanceExperiment.findFirst({
        where: { ...scope, id: cursor },
        select: { id: true },
      }))
    )
      throw new ServiceError("Invalid history cursor.", 404);
    const rows = await prisma.performanceExperiment.findMany({
      where: scope,
      include: { capture: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 26,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return NextResponse.json(
      {
        experiments: rows.slice(0, 25).map(coachRecord),
        next: rows.length > 25 ? rows[24].id : null,
      },
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}
export async function POST(req: Request, { params }: Context) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  try {
    origin(req);
    const parsed = create.safeParse(await req.json().catch(() => null));
    if (!parsed.success)
      throw new ServiceError(
        "Confirm the business, one change, and promotion context before saving.",
      );
    const data = parsed.data,
      propertyId = (await params).id;
    const property = await ownedSocialProperty(
        propertyId,
        session.user.id,
        data.platform,
      ),
      scope = await coachScope(propertyId, session.user.id, data.platform, property);
    const limited = await enforceRateLimit(
      "coach-write",
      session.user.id,
      30,
      3600,
    );
    if (limited) return limited;
    const requestKey = createHash("sha256")
      .update(
        JSON.stringify({
          ...data,
          contentIds: [...new Set(data.contentIds)].sort(),
        }),
      )
      .digest("hex");
    const existing = await prisma.performanceExperiment.findFirst({
      where: { ...scope, id: data.id },
      include: { capture: true },
    });
    if (existing) {
      const saved = coachRecord(existing);
      if (saved.plan.requestKey !== requestKey)
        throw new ServiceError(
          "This save identifier was already used for a different plan.",
          409,
        );
      return NextResponse.json({ experiment: saved }, { headers });
    }
    const items = await coachObservations(
        property,
        data.platform,
        data.contentIds,
      ),
      brief = buildContentBrief(items, data.goal);
    if (!brief.finding || brief.finding.post.id !== data.referenceId)
      throw new ServiceError(
        "The baseline changed or is no longer eligible. Refresh content and review it first.",
        409,
      );
    const plan: CoachPlan = {
      schemaVersion: 1,
      requestKey,
      goal: data.goal,
      business: data.business,
      change: data.change,
      promotion: data.promotion,
      draft: data.draft,
      reference: freezeCoachObservation(brief.finding.post),
      peers: brief.finding.peers
        .map(freezeCoachObservation)
        .sort((a, b) => a.id.localeCompare(b.id)),
    };
    await prisma.performanceExperiment.createMany({
      data: [{ id: data.id, ...scope, planJson: JSON.stringify(plan) }],
      skipDuplicates: true,
    });
    const row = await prisma.performanceExperiment.findFirst({
      where: { ...scope, id: data.id },
      include: { capture: true },
    });
    if (!row || coachRecord(row).plan.requestKey !== requestKey)
      throw new ServiceError(
        "This experiment changed during saving. Reload before trying again.",
        409,
      );
    return NextResponse.json(
      { experiment: coachRecord(row) },
      { status: 201, headers },
    );
  } catch (error) {
    return failure(error);
  }
}
export async function PATCH(req: Request, { params }: Context) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  try {
    origin(req);
    const parsed = patch.safeParse(await req.json().catch(() => null));
    if (!parsed.success)
      throw new ServiceError("Choose a valid experiment action.");
    const data = parsed.data,
      propertyId = (await params).id;
    const property = await ownedSocialProperty(
        propertyId,
        session.user.id,
        data.platform,
        data.action !== "publish",
      ),
      scope = await coachScope(propertyId, session.user.id, data.platform, property);
    const limited = await enforceRateLimit(
      "coach-write",
      session.user.id,
      30,
      3600,
    );
    if (limited) return limited;
    const row = await prisma.performanceExperiment.findFirst({
      where: { ...scope, id: data.id },
      include: { capture: true },
    });
    if (!row) throw new ServiceError("Experiment not found", 404);
    const saved = coachRecord(row);
    if (saved.version !== data.version)
      throw new ServiceError(
        "This experiment changed in another tab. Reload the journal.",
        409,
      );
    if (saved.status === "completed" || saved.status === "stopped")
      throw new ServiceError(
        "Final reviews are kept as recorded. Plan a new experiment instead.",
        409,
      );
    let status: CoachExperiment["status"] = saved.status;
    let publication = saved.publication,
      notes = saved.notes;
    if (data.action === "automation") {
      if (saved.status !== "running" || !publication) throw new ServiceError("Link a published post first.", 409);
    } else if (data.action === "stop") {
      status = "stopped";
      notes = data.notes;
    } else if (data.action === "publish") {
      if (saved.status !== "planned")
        throw new ServiceError("A published post is already linked.", 409);
      const [post] = await coachObservations(property, data.platform, [
        data.postId,
      ]);
      if (
        !post ||
        post.format !== saved.plan.reference.format ||
        Date.parse(post.publishedAt) < row.createdAt.getTime() ||
        Date.parse(post.publishedAt) > Date.now() ||
        Date.parse(post.observedAt) > Date.now() ||
        Date.parse(post.observedAt) < Date.parse(post.publishedAt) ||
        [saved.plan.reference, ...saved.plan.peers].some(
          (p) => p.id === post.id,
        )
      )
        throw new ServiceError(
          "Load a new post of the same format, published after this plan was saved.",
          409,
        );
      publication = {
        schemaVersion: 1,
        post: freezeCoachObservation(post),
        promotion: data.promotion,
        review: null,
      };
      status = "running";
    } else {
      if (saved.status !== "running" || !publication)
        throw new ServiceError(
          "Link the published post before reviewing.",
          409,
        );
      const [post] = await coachObservations(property, data.platform, [
        publication.post.id,
      ]);
      const review = assessCoachExperiment(
        saved.plan,
        publication,
        capturedPost(saved, row.capture?.capturedJson ?? null) ?? post ?? null,
      );
      if (review.kind === "waiting") throw new ServiceError(review.reason, 409);
      publication = { ...publication, review } as CoachPublication;
      status = "completed";
      notes = data.notes;
    }
    const changed = await prisma.performanceExperiment.updateMany({
      where: {
        ...scope,
        id: data.id,
        version: data.version,
        status: saved.status,
        property: {
          pageId: property.pageId,
          instagramId: property.instagramId,
          connection: { userId: session.user.id },
        },
      },
      data: {
        status,
        outcomeJson: publication ? JSON.stringify(publication) : null,
        notes,
        version: { increment: 1 },
      },
    });
    if (changed.count !== 1)
      throw new ServiceError(
        "The source or experiment changed. Reload the journal.",
        409,
      );
    if (status === "running") {
      await ensureCoachCapture(row.id, { ...saved, status, publication });
      if (data.action === "automation") {
        const preferences = await prisma.coachCapture.updateMany({ where: { experimentId: row.id, experiment: { version: row.version + 1, status: "running", ...scope } },
          data: { captureEnabled: data.captureEnabled, emailEnabled: data.emailEnabled, nextAttemptAt: new Date(), reminderAt: new Date(), leaseUntil: null, claimId: null } });
        if (preferences.count !== 1) throw new ServiceError("The experiment changed before preferences were saved. Reload the journal.", 409);
      }
    }
    const capture = await prisma.coachCapture.findUnique({ where: { experimentId: row.id } });
    return NextResponse.json(
      {
        experiment: coachRecord({
          ...row,
          capture,
          status,
          outcomeJson: publication ? JSON.stringify(publication) : null,
          notes,
          version: row.version + 1,
          updatedAt: new Date(),
        }),
      },
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}
