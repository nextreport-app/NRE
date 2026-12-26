import { prisma } from "@/lib/prisma";
import { matchesReportingRoutine } from "@/lib/report-reminders/completion-matching";
import { oauthAppOrigin } from "@/lib/app-base-url";
import { buildReportEmailDefaultMessage, buildReportEmailSubject } from "@/lib/email-template";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { apiErrorResponse } from "@/lib/api-error";
import {
  manualReportEmailSchema,
  needsAttachmentCheck,
  reportEmailPreview,
  sendManualReport,
  cancelManualReportEmail,
} from "@/lib/report-delivery/manual";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
export const maxDuration = 300;
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const {
      report,
      user,
      recipients,
      pending,
      digest,
      summary,
      deliveryDefaults,
    } = await reportEmailPreview(id, session.user.id);
    const routines = (
      await prisma.reportingRoutine.findMany({
        where: {
          clientId: report.clientId,
          client: { userId: session.user.id },
          enabled: true,
        },
        orderBy: { name: "asc" },
        take: 20,
      })
    )
      .filter((r) =>
        matchesReportingRoutine(r, {
          platform: report.platform,
          reportType: report.reportType,
        }),
      )
      .map((r) => ({ id: r.id, name: r.name }));
    return NextResponse.json(
      {
        routines,
        digest,
        recipients,
        clientId: report.clientId,
        deliveryDefaults,
        // The sender creates a protected snapshot. Never embed the mutable report URL in the message.
        defaultMessage: buildReportEmailDefaultMessage({clientName: report.client.accountName, platform: report.platform, ...summary, shareLink: ""}),
        needsAttachmentCheck: needsAttachmentCheck(report.summaryJson),
        pending,
        replyTo: user.email,
        verified: !!user.emailVerified,
        clientName: report.client.accountName,
        subject: buildReportEmailSubject({
          clientName: report.client.accountName,
          platform: report.platform,
          ...summary,
        }),
        hasAttachment: !!report.filePath,
        acceptedCount: report.emailsSent,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "report-email:preview");
  }
}
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== oauthAppOrigin(request.url))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const parsed = manualReportEmailSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success)
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Check the email settings.",
        },
        { status: 400 },
      );
    const limit = await enforceRateLimit(
      "report-email",
      session.user.id,
      20,
      60,
    );
    if (limit) return limit;
    const { id } = await params;
    const result = await sendManualReport(id, session.user.id, parsed.data);
    return NextResponse.json(
      { success: result.accepted, ...result },
      { status: result.accepted ? 200 : 202 },
    );
  } catch (error) {
    return apiErrorResponse(error, "report-email:send");
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== oauthAppOrigin(request.url))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const body = await request.json().catch(() => null);
    if (
      typeof body?.requestId !== "string" ||
      !/^(?:[a-f0-9]{64}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(
        body.requestId,
      )
    )
      return NextResponse.json(
        { error: "Choose a valid send request." },
        { status: 400 },
      );
    const { id } = await params;
    return NextResponse.json(
      await cancelManualReportEmail(id, session.user.id, body.requestId),
    );
  } catch (error) {
    return apiErrorResponse(error, "report-email:cancel");
  }
}
