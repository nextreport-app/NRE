import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api-error";
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const body = z
      .object({
        requirements: z.string().trim().min(1).max(4000),
        expectedVersion: z.iso.datetime(),
      })
      .safeParse(await req.json().catch(() => null));
    if (!body.success)
      return NextResponse.json(
        { error: "Add the requested information." },
        { status: 400 },
      );
    const result = await prisma.templateConversionRequest.updateMany({
      where: {
        id,
        userId: session.user.id,
        status: "NEEDS_INFO",
        updatedAt: new Date(body.data.expectedVersion),
      },
      data: { requirements: body.data.requirements, status: "SUBMITTED" },
    });
    return result.count
      ? NextResponse.json({ ok: true })
      : NextResponse.json(
          { error: "Reload this request before replying." },
          { status: 409 },
        );
  } catch (error) {
    return apiErrorResponse(error, "template-conversions:reply");
  }
}

/** Remove the owner's submission from their list and stop pending conversion.
 * Keep private source files, delivery references and approved assets intact.
 */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const input = z
      .object({ expectedVersion: z.iso.datetime() })
      .safeParse(await req.json().catch(() => null));
    if (!input.success)
      return NextResponse.json(
        { error: "Reload this submission before removing it." },
        { status: 400 },
      );
    const saved = await prisma.templateConversionRequest.updateMany({
      where: {
        id,
        userId: session.user.id,
        updatedAt: new Date(input.data.expectedVersion),
        status: { notIn: ["UPLOADING", "REMOVED"] },
      },
      data: { status: "REMOVED" },
    });
    return saved.count
      ? NextResponse.json({ ok: true, removed: true })
      : NextResponse.json(
          {
            error:
              "Reload this submission; it changed or is no longer available.",
          },
          { status: 409 },
        );
  } catch (error) {
    return apiErrorResponse(error, "template-conversions:remove");
  }
}
