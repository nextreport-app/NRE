import { requireAdminAccess } from "@/lib/admin-access";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
export async function GET(req: Request) {
  try {
    const session = await auth();
    await requireAdminAccess(session);
    const query = new URL(req.url).searchParams;
    const history = query.get("history") === "1";
    const requestId = query.get("request");
    if (requestId && requestId.length > 120)
      return NextResponse.json(
        { error: "Invalid request link." },
        { status: 400 },
      );
    const q = (query.get("q") ?? "").trim().slice(0, 120);
    const page = Math.max(
      1,
      Math.min(10000, Math.floor(Number(query.get("page")) || 1)),
    );
    const where = {
      ...(requestId
        ? { id: requestId, status: { not: "UPLOADING" } }
        : {
            status: history
              ? { in: ["APPROVED", "REJECTED", "CLOSED", "REMOVED"] }
              : {
                  notIn: [
                    "APPROVED",
                    "REJECTED",
                    "CLOSED",
                    "REMOVED",
                    "UPLOADING",
                  ],
                },
          }),
      ...(!requestId && q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" as const } },
              {
                user: { email: { contains: q, mode: "insensitive" as const } },
              },
              {
                client: {
                  accountName: { contains: q, mode: "insensitive" as const },
                },
              },
            ],
          }
        : {}),
    };
    const total = await prisma.templateConversionRequest.count({ where });
    const requests = await prisma.templateConversionRequest.findMany({
      where,
      orderBy: history ? { updatedAt: "desc" } : { createdAt: "asc" },
      take: 50,
      skip: requestId ? 0 : (page - 1) * 50,
      select: {
        id: true,
        name: true,
        originalFileName: true,
        requirements: true,
        status: true,
        customerMessage: true,
        estimatedReadyAt: true,
        mappedTemplateId: true,
        reviewNotes: true,
        approvedBy: true,
        createdAt: true,
        updatedAt: true,
        user: { select: { email: true } },
        client: { select: { id: true, accountName: true } },
      },
    });
    return NextResponse.json(
      { requests, total, page },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "template-conversions:admin-list");
  }
}
