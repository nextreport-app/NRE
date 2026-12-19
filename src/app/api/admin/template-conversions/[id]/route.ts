import { requireAdminAccess } from "@/lib/admin-access";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api-error";
import {
  stageConvertedTemplate,
  publishConvertedTemplate,
  SOURCE_LIMIT,
} from "@/lib/template-conversions/service";
import { FROM_ADDRESS, getResendClient } from "@/lib/email";
export const maxDuration = 120;
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  try {
    await requireAdminAccess(session);
    const { id } = await params;
    const parsed = z
      .object({
        action: z.enum(["update", "publish", "close", "reopen"]),
        expectedVersion: z.iso.datetime(),
        status: z.enum(["IN_PROGRESS", "NEEDS_INFO", "REJECTED"]).optional(),
        customerMessage: z.string().trim().max(2000).optional(),
        estimatedReadyAt: z.iso.datetime().nullable().optional(),
        reviewNotes: z.string().max(8000).optional(),
        checks: z.record(z.string(), z.boolean()).optional(),
      })
      .safeParse(await req.json().catch(() => null));
    if (!parsed.success)
      return NextResponse.json(
        { error: "Invalid review update." },
        { status: 400 },
      );
    const input = parsed.data;
    if (input.action === "close" || input.action === "reopen") {
      if (input.action === "close" && !input.customerMessage)
        return NextResponse.json(
          { error: "Explain why this request is being closed." },
          { status: 400 },
        );
      const saved = await prisma.templateConversionRequest.updateMany({
        where: {
          id,
          updatedAt: new Date(input.expectedVersion),
          status:
            input.action === "close"
              ? {
                  in: [
                    "SUBMITTED",
                    "IN_PROGRESS",
                    "NEEDS_INFO",
                    "READY_FOR_REVIEW",
                  ],
                }
              : { in: ["CLOSED", "REJECTED"] },
        },
        data: {
          status: input.action === "close" ? "CLOSED" : "IN_PROGRESS",
          customerMessage:
            input.customerMessage ?? "Request reopened for conversion.",
        },
      });
      return saved.count
        ? NextResponse.json({ ok: true })
        : NextResponse.json(
            {
              error:
                "Reload this request; it changed or cannot be closed/reopened.",
            },
            { status: 409 },
          );
    }
    if (input.action === "publish") {
      const owner = await publishConvertedTemplate(id, session!.user.email!, {
        expectedVersion: input.expectedVersion,
        reviewNotes: input.reviewNotes ?? "",
        checks: input.checks ?? {},
      });
      let emailSent = false;
      try {
        const user = await prisma.user.findUnique({
          where: { id: owner },
          select: { email: true },
        });
        if (user?.email && process.env.RESEND_API_KEY) {
          const result = await getResendClient().emails.send({
            from: FROM_ADDRESS,
            to: user.email,
            subject: "Your NextReport template is ready",
            text: `Your converted report template has passed our review and is ready. Open Account settings → Custom report templates to preview it, then select it in Review & generate when creating a report. ${process.env.NEXTAUTH_URL ?? "https://nextreport.net"}/account#report-designs`,
          });
          emailSent = !result.error;
        }
      } catch {
        // Publication succeeded. Surface notification failure without undoing approval.
      }
      return NextResponse.json({ ok: true, emailSent });
    }
    if (
      !input.status ||
      ((input.status === "NEEDS_INFO" || input.status === "REJECTED") &&
        !input.customerMessage)
    )
      return NextResponse.json(
        { error: "Choose a status and explain the next step to the customer." },
        { status: 400 },
      );
    const saved = await prisma.templateConversionRequest.updateMany({
      where: {
        id,
        status: {
          in: ["SUBMITTED", "IN_PROGRESS", "NEEDS_INFO", "READY_FOR_REVIEW"],
        },
        updatedAt: new Date(input.expectedVersion),
      },
      data: {
        status: input.status,
        customerMessage: input.customerMessage ?? "",
        ...(input.estimatedReadyAt !== undefined
          ? {
              estimatedReadyAt: input.estimatedReadyAt
                ? new Date(input.estimatedReadyAt)
                : null,
            }
          : {}),
      },
    });
    return saved.count
      ? NextResponse.json({ ok: true })
      : NextResponse.json(
          { error: "Reload this request; it changed or is already closed." },
          { status: 409 },
        );
  } catch (error) {
    return apiErrorResponse(error, "template-conversions:review");
  }
}
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  try {
    await requireAdminAccess(session);
    const { id } = await params;
    if (Number(req.headers.get("content-length") ?? 0) > SOURCE_LIMIT + 20000)
      return NextResponse.json(
        { error: "Keep the converted file under 4 MB." },
        { status: 413 },
      );
    const form = await req.formData(),
      file = form.get("file"),
      variant = form.get("variant"),
      name = String(form.get("name") ?? "").trim(),
      expectedVersion = String(form.get("expectedVersion") ?? "");
    if (
      !(file instanceof File) ||
      file.size > SOURCE_LIMIT ||
      !file.name.toLowerCase().endsWith(".pptx") ||
      !name ||
      name.length > 80 ||
      !["DARK", "LIGHT"].includes(String(variant))
    )
      return NextResponse.json(
        { error: "Upload a mapped .pptx, name and base variant." },
        { status: 400 },
      );
    const assetId = await stageConvertedTemplate(id, session!.user.email!, {
      name,
      variant: variant as "DARK" | "LIGHT",
      expectedVersion,
      bytes: Buffer.from(await file.arrayBuffer()),
    });
    return NextResponse.json({ ok: true, assetId });
  } catch (error) {
    return apiErrorResponse(error, "template-conversions:stage");
  }
}
