import { oauthAppOrigin } from "@/lib/app-base-url";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateShareToken } from "@/lib/share-token";
import { apiErrorResponse } from "@/lib/api-error";
import { ServiceError } from "@/lib/service-error";
import { reportOutcomes } from "@/lib/report-delivery/receipts";
import { isReportPublished } from "@/lib/report-publication";

type Context = { params: Promise<{ id: string }> };
const noStore = { headers: { "Cache-Control": "private, no-store" } };

export async function GET(_request: Request, { params }: Context) {
  const userId = (await auth())?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const report = await prisma.report.findFirst({
      where: { id, status: "COMPLETE", client: { userId } },
      select: { clientId: true, shareToken: true, requiresApproval: true, approvedAt: true },
    });
    if (!report) return NextResponse.json({ error: "Report not found" }, { status: 404 });
    const saved = await prisma.reportArchive.findMany({
      where: {
        originalReportId: id, clientId: report.clientId, client: { userId },
        availableAt: { not: null }, expiresAt: { gt: new Date() },
      },
      select: { id: true, availableAt: true, sentAt: true, sendCount: true, expiresAt: true, revokedAt: true,
        deliveries:{where:{userId,status:"ACCEPTED"},orderBy:{acceptedAt:"desc"},take:10,select:{payloadJson:true,acceptedAt:true,receipts:{select:{state:true,recipientSlot:true,occurredAt:true}}}},
      },
      orderBy: { availableAt: "desc" },
    });
    const copies=saved.map(({deliveries,...copy})=>({...copy,outcomes:deliveries.flatMap(reportOutcomes)}));
    const pending = !isReportPublished(report);
    return NextResponse.json({ shareToken: pending ? null : report.shareToken, pending, copies }, noStore);
  } catch (error) {
    return apiErrorResponse(error, "reports:access");
  }
}

export async function POST(request: Request, { params }: Context) {
  const userId = (await auth())?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== oauthAppOrigin(request.url))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const action = (await request.json().catch(() => null))?.action;
  if (!["disable", "reset", "disableAll"].includes(action))
    return NextResponse.json({ error: "Choose a link action." }, { status: 400 });
  try {
    const { id } = await params;
    const shareToken = action === "reset" ? generateShareToken() : null;
    await prisma.$transaction(async tx => {
      // Same lock order as review/approval, then serialize with archive creation.
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(734020)`;
      await tx.$queryRaw`SELECT "id" FROM "Report" WHERE "id" = ${id} FOR UPDATE`;
      const report = await tx.report.findFirst({
        where: { id, status: "COMPLETE", client: { userId } },
        select: { clientId: true, requiresApproval: true, approvedAt: true, shareToken: true,
          scheduleRun: { select: { id: true, status: true } } },
      });
      if (!report) throw new ServiceError("Report not found", 404);
      const run = report.scheduleRun;
      if (shareToken && !isReportPublished(report))
        throw new ServiceError("Approve the draft before sharing.", 409);
      if (run && ["SENDING", "REVIEW"].includes(run.status))
        throw new ServiceError("Check the pending delivery before changing links.", 409);
      const invalidate = run?.status === "APPROVED" && report.shareToken !== shareToken;
      await tx.report.update({
        where: { id }, data: { shareToken, ...(invalidate ? { approvedAt: null } : {}) },
      });
      if (invalidate)
        await tx.scheduledReportRun.update({
          where: { id: run.id }, data: { status: "READY", approvalDigest: null, approvedAt: null },
        });
      if (action === "disableAll") {
        // Include reserved copies so a pending delivery cannot restore a disabled URL.
        await tx.reportArchive.updateMany({
          where: { originalReportId: id, clientId: report.clientId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    });
    return NextResponse.json({ shareToken }, noStore);
  } catch (error) {
    return apiErrorResponse(error, "reports:share-link");
  }
}
