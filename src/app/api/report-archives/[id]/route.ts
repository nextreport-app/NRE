import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { oauthAppOrigin } from "@/lib/app-base-url";
import { apiErrorResponse } from "@/lib/api-error";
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
    const b = z
      .object({ shared: z.boolean() })
      .strict()
      .safeParse(await request.json().catch(() => null));
    if (!b.success)
      return NextResponse.json(
        { error: "Choose a shared-link setting." },
        { status: 400 },
      );
    const { id } = await params;
    const changed = await prisma.reportArchive.updateMany({
      where: {
        id,
        client: { userId: session.user.id },
        availableAt: { not: null },
        expiresAt: { gt: new Date() },
      },
      data: { revokedAt: b.data.shared ? null : new Date() },
    });
    if (!changed.count)
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiErrorResponse(e, "report-archive:sharing");
  }
}
