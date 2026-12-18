import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { ownedArchive } from "@/lib/report-archives/service";
import { reportDownloadResponse } from "@/lib/report-download-response";
import { apiErrorResponse } from "@/lib/api-error";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params,
      a = await ownedArchive(id, session.user.id);
    if (!a?.filePath)
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    return reportDownloadResponse(request, a.filePath, a.fileName);
  } catch (e) {
    return apiErrorResponse(e, "report-archive:download");
  }
}
