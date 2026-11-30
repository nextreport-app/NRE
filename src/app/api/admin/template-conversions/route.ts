import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireTemplateReviewer } from "@/lib/template-conversions/service";
import { apiErrorResponse } from "@/lib/api-error";
export async function GET(req: Request) {
  try {
    const session = await auth();
    requireTemplateReviewer(session?.user?.email);
    const history = new URL(req.url).searchParams.get("history") === "1";
    const requests = await prisma.templateConversionRequest.findMany({
      where: {
        status: history
          ? { in: ["APPROVED", "REJECTED"] }
          : { notIn: ["APPROVED", "REJECTED", "UPLOADING"] },
      },
      orderBy: history ? { updatedAt: "desc" } : { createdAt: "asc" },
      take: 200,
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
      { requests },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "template-conversions:admin-list");
  }
}
