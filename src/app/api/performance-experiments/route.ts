import { oauthAppOrigin } from "@/lib/app-base-url";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ServiceError } from "@/lib/service-error";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { apiErrorResponse } from "@/lib/api-error";
import {
  createSchema,
  patchSchema,
  scopeSchema,
  planSchema,
  readOutcomeRecord,
  earliestReview,
  metricValue,
  type ExperimentScope,
  type Experiment,
} from "@/lib/experiments/model";
import {
  sameCrmMapping,
  crmCountUnitMatches,
} from "@/lib/experiments/crm-mapping";
import type { PerformanceExperiment } from "@/generated/prisma/client";
const headers = { "Cache-Control": "private, no-store" };
const today = () => new Date().toISOString().slice(0, 10);
function validOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== oauthAppOrigin(req.url))
    throw new ServiceError("Invalid origin", 403);
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    throw new ServiceError("Send JSON experiment data.", 415);
}
async function authorizedScope(scope: ExperimentScope, userId: string) {
  if (scope.provider === "social") {
    const property = await prisma.socialProperty.findFirst({
      where: { id: scope.propertyId, connection: { userId } },
      select: { id: true, instagramId: true },
    });
    if (
      !property ||
      (scope.sourceKey.startsWith("instagram:") && !property.instagramId)
    )
      throw new ServiceError("Not found", 404);
    return {
      userId,
      clientId: null,
      propertyId: property.id,
      provider: scope.provider,
      sourceKey: scope.sourceKey,
    };
  }
  const client = await prisma.client.findFirst({
    where: { id: scope.clientId, userId },
    select: {
      id: true,
      metaAdAccountId: true,
      ga4PropertyId: true,
      gscSiteUrl: true,
    },
  });
  if (!client) throw new ServiceError("Not found", 404);
  const bound =
    scope.provider === "meta"
      ? client.metaAdAccountId?.replace(/^act_/, "")
      : scope.provider === "ga4"
        ? client.ga4PropertyId
        : client.gscSiteUrl;
  if (!bound || bound !== scope.sourceKey)
    throw new ServiceError(
      "This data source changed. Reload the dashboard.",
      409,
    );
  return {
    userId,
    clientId: client.id,
    propertyId: null,
    provider: scope.provider,
    sourceKey: scope.sourceKey,
  };
}
function record(row: PerformanceExperiment): Experiment {
  return {
    id: row.id,
    version: row.version,
    status: row.status as Experiment["status"],
    plan: planSchema.parse(JSON.parse(row.planJson)),
    ...readOutcomeRecord(row.outcomeJson),
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
function validBaseline(end: string, maturityDays: number) {
  if (end >= today())
    throw new ServiceError("Baseline must use completed UTC calendar days.");
  const ready = new Date(
    Date.parse(end + "T00:00Z") + (maturityDays + 1) * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  if (today() < ready)
    throw new ServiceError(
      `Let the baseline cohort finish its declared outcome lag before saving. Ready from ${ready} (UTC).`,
    );
}
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  try {
    const url = new URL(req.url),
      query = Object.fromEntries(url.searchParams);
    const cursor = query.cursor;
    delete query.cursor;
    if (cursor && !z.string().uuid().safeParse(cursor).success)
      throw new ServiceError("Choose a valid history page.");
    const parsed = scopeSchema.safeParse(query);
    if (!parsed.success) throw new ServiceError("Choose a valid data source.");
    const where = await authorizedScope(parsed.data, session.user.id);
    if (
      cursor &&
      !(await prisma.performanceExperiment.findFirst({
        where: { id: cursor, ...where },
        select: { id: true },
      }))
    )
      throw new ServiceError("History page not found", 404);
    const rows = await prisma.performanceExperiment.findMany({
      where,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 101,
    });
    return NextResponse.json(
      {
        experiments: rows.slice(0, 100).map(record),
        hasMore: rows.length > 100,
        nextCursor: rows.length > 100 ? rows[99].id : null,
      },
      { headers },
    );
  } catch (e) {
    return apiErrorResponse(e, "experiments:get");
  }
}
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  try {
    validOrigin(req);
    const body = createSchema.safeParse(await req.json().catch(() => null));
    if (!body.success)
      throw new ServiceError(
        body.error.issues[0]?.message ?? "Check the experiment plan.",
      );
    const { id, scope, plan } = body.data,
      where = await authorizedScope(scope, session.user.id);
    validBaseline(plan.baselinePeriod.end, plan.maturityDays);
    const limited = await enforceRateLimit(
      "experiment-write",
      session.user.id,
      30,
      60,
    );
    if (limited) return limited;
    // INSERT ON CONFLICT DO NOTHING handles concurrent retries without rewriting a saved plan.
    await prisma.performanceExperiment.createMany({
      data: [{ id, ...where, planJson: JSON.stringify(plan) }],
      skipDuplicates: true,
    });
    const row = await prisma.performanceExperiment.findFirst({
      where: { id, ...where },
    });
    if (
      !row ||
      row.userId !== where.userId ||
      row.clientId !== where.clientId ||
      row.propertyId !== where.propertyId ||
      row.provider !== where.provider ||
      row.sourceKey !== where.sourceKey
    )
      throw new ServiceError("Not found", 404);
    if (
      JSON.stringify(planSchema.parse(JSON.parse(row.planJson))) !==
      JSON.stringify(plan)
    )
      throw new ServiceError(
        "This plan was already saved with different details. Reload experiments and revise the saved plan.",
        409,
      );
    return NextResponse.json({ experiment: record(row) }, { headers });
  } catch (e) {
    return apiErrorResponse(e, "experiments:create");
  }
}
export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  try {
    validOrigin(req);
    const body = patchSchema.safeParse(await req.json().catch(() => null));
    if (!body.success)
      throw new ServiceError(
        body.error.issues[0]?.message ?? "Check the experiment update.",
      );
    const value = body.data,
      scope = await authorizedScope(value.scope, session.user.id);
    const limited = await enforceRateLimit(
      "experiment-write",
      session.user.id,
      30,
      60,
    );
    if (limited) return limited;
    const row = await prisma.performanceExperiment.findFirst({
      where: { id: value.id, ...scope },
    });
    if (!row) throw new ServiceError("Not found", 404);
    if (row.version !== value.version)
      throw new ServiceError(
        "This experiment changed in another tab. Reload experiments before retrying.",
        409,
      );
    const saved = record(row),
      data: {
        status?: string;
        planJson?: string;
        outcomeJson?: string;
        notes?: string;
        version: { increment: number };
      } = { version: { increment: 1 } };
    if (value.action === "revise") {
      if (row.status !== "planned")
        throw new ServiceError(
          "The plan is locked after starting. Create a new experiment for a different plan.",
          409,
        );
      validBaseline(value.plan.baselinePeriod.end, value.plan.maturityDays);
      data.planJson = JSON.stringify(value.plan);
    } else if (value.action === "start") {
      if (row.status !== "planned")
        throw new ServiceError("Only a planned experiment can start.", 409);
      if (saved.plan.testPeriod.start !== today())
        throw new ServiceError(
          "Mark started on the planned start date, or revise the dates first.",
        );
      data.status = "running";
    } else if (value.action === "stop") {
      if (row.status !== "planned" && row.status !== "running")
        throw new ServiceError("This experiment is already closed.", 409);
      data.status = "stopped";
      data.notes = value.notes;
    } else {
      if (row.status !== "running")
        throw new ServiceError(
          "Start the experiment before recording final outcomes.",
          409,
        );
      if (today() < earliestReview(saved.plan))
        throw new ServiceError(
          `Wait for completed test days and the declared outcome lag. Review from ${earliestReview(saved.plan)} (UTC).`,
        );
      if (metricValue(saved.plan.metric, value.outcome) === null)
        throw new ServiceError(
          "Enter the counts or amounts required for the primary metric; its denominator must exceed zero.",
        );
      data.status = "completed";
      if (value.crmMapping) {
        if (!crmCountUnitMatches(value.crmMapping, value.outcome))
          throw new ServiceError(
            "Outcome counts differ from the CRM acquisition record unit.",
          );
        if (value.crmMapping.currency !== saved.plan.currency)
          throw new ServiceError(
            "CRM mapping currency differs from the experiment.",
          );
        if (
          saved.plan.crmMapping &&
          !sameCrmMapping(saved.plan.crmMapping, value.crmMapping)
        )
          throw new ServiceError(
            "Use the baseline CRM mapping for comparable outcomes, or enter independently verified aggregates manually.",
            409,
          );
      }
      data.outcomeJson = JSON.stringify(
        value.crmMapping
          ? {
              schemaVersion: 2,
              values: value.outcome,
              crmMapping: value.crmMapping,
            }
          : value.outcome,
      );
      data.notes = value.notes;
    }
    const result = await prisma.performanceExperiment.updateMany({
      where: { id: row.id, ...scope, version: row.version, status: row.status },
      data,
    });
    if (!result.count)
      throw new ServiceError(
        "This experiment changed in another tab. Reload before retrying.",
        409,
      );
    return NextResponse.json(
      {
        experiment: {
          ...saved,
          version: saved.version + 1,
          status: (data.status ?? saved.status) as Experiment["status"],
          plan: value.action === "revise" ? value.plan : saved.plan,
          outcome: value.action === "complete" ? value.outcome : saved.outcome,
          ...(value.action === "complete" && value.crmMapping
            ? { outcomeCrmMapping: value.crmMapping }
            : {}),
          notes: data.notes ?? saved.notes,
          updatedAt: new Date().toISOString(),
        },
      },
      { headers },
    );
  } catch (e) {
    return apiErrorResponse(e, "experiments:update");
  }
}
