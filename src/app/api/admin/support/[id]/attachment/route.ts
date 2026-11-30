import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requireAdminAccess } from "@/lib/admin-access";
import { prisma } from "@/lib/prisma";
import { reportDownloadResponse } from "@/lib/report-download-response";
import { apiErrorResponse } from "@/lib/api-error";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdminAccess(await auth());
    const { id } = await params;
    const ticket = await prisma.supportTicket.findUnique({
      where: { id },
      select: { attachmentUrl: true, attachmentFileName: true },
    });
    if (!ticket?.attachmentUrl)
      return NextResponse.json(
        { error: "Attachment not available." },
        { status: 404 },
      );
    const response = await reportDownloadResponse(
      req,
      ticket.attachmentUrl,
      ticket.attachmentFileName ?? "Support-attachment",
    );
    response.headers.set("Content-Type", "application/octet-stream");
    return response;
  } catch (error) {
    return apiErrorResponse(error, "admin:support-attachment");
  }
}
