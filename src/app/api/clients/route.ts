import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { clientSchema } from "@/lib/validators/client";
import { apiErrorResponse } from "@/lib/api-error";
import { createClientOnceWithinCapacity } from "@/lib/atomic-client-create";
import { z } from "zod";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const clients = await prisma.client.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ clients });
  } catch (err) {
    return apiErrorResponse(err, "clients:list");
  }
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const requestId = req.headers.get("idempotency-key");
  if (requestId !== null && !z.string().uuid().safeParse(requestId).success) {
    return NextResponse.json({ error: "Invalid client creation request. Reload and try again." }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = clientSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  try {
    // The transaction enforces verification, subscription and capacity after
    // recovering a prior committed request, including when that filled the last slot.
    const result = await createClientOnceWithinCapacity(session.user.id, parsed.data, requestId ?? undefined);
    return NextResponse.json(result, { status: result.reused ? 200 : 201 });
  } catch (err) {
    return apiErrorResponse(err, "clients:create");
  }
}
