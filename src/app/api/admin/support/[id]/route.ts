import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { requireAdminAccess } from "@/lib/admin-access";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdminAccess(await auth());
    const input = z
      .object({
        status: z.enum(["OPEN", "CLOSED"]),
        expectedVersion: z.iso.datetime(),
      })
      .safeParse(await req.json().catch(() => null));
    if (!input.success)
      return NextResponse.json(
        { error: "Invalid ticket update." },
        { status: 400 },
      );
    const { id } = await params;
    const result = await prisma.supportTicket.updateMany({
      where: { id, updatedAt: new Date(input.data.expectedVersion) },
      data: { status: input.data.status },
    });
    return result.count
      ? NextResponse.json({ ok: true })
      : NextResponse.json(
          { error: "Refresh this ticket; it changed or no longer exists." },
          { status: 409 },
        );
  } catch (error) {
    return apiErrorResponse(error, "admin:support-update");
  }
}
