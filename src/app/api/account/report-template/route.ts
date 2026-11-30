import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const input = z
    .object({ template: z.enum(["DARK", "LIGHT"]) })
    .safeParse(await req.json().catch(() => null));
  if (!input.success)
    return NextResponse.json(
      { error: "Choose Dark or Light." },
      { status: 400 },
    );
  try {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { defaultReportTemplate: input.data.template },
      select: { id: true },
    });
    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "account:report-template");
  }
}
