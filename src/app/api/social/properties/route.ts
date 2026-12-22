import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { socialConfigured } from "@/lib/social/graph";
import { apiErrorResponse } from "@/lib/api-error";
const headers = { "Cache-Control": "private, no-store" };
export async function GET() {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const connections = await prisma.socialConnection.findMany({
      where: { userId: session.user.id },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        displayName: true,
        externalUserId: true,
        tokenExpiresAt: true,
        updatedAt: true,
        properties: {
          select: {
            id: true,
            name: true,
            category: true,
            instagramUsername: true,
            instagramId: true,
            updatedAt: true,
          },
        },
      },
    });
    return NextResponse.json(
      {
        configured: socialConfigured(),
        connections: connections.map((connection) => ({
          id: connection.id,
          name: connection.displayName,
          facebookId: connection.externalUserId,
          expired: connection.tokenExpiresAt.getTime() <= Date.now(),
          properties: connection.properties.map((property) => ({
            id: property.id,
            name: property.name,
            category: property.category,
            instagramUsername: property.instagramUsername,
            hasInstagram: !!property.instagramId,
            sourceRevision: `${property.updatedAt.toISOString()}:${connection.updatedAt.toISOString()}`,
          })),
        })),
      },
      { headers },
    );
  } catch (error) {
    return apiErrorResponse(error, "social:properties");
  }
}
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = z
    .object({ connectionId: z.string().min(1).max(100) })
    .strict()
    .safeParse(await req.json().catch(() => null));
  if (!body.success)
    return NextResponse.json(
      { error: "Choose a social connection." },
      { status: 400 },
    );
  try {
    const result = await prisma.socialConnection.deleteMany({
      where: { id: body.data.connectionId, userId: session.user.id },
    });
    return result.count
      ? NextResponse.json({ ok: true }, { headers })
      : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    return apiErrorResponse(error, "social:disconnect");
  }
}
