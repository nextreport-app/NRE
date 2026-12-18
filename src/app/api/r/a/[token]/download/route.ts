import { NextResponse } from "next/server";
import { activeArchiveByToken } from "@/lib/report-archives/service";
import { reportDownloadResponse } from "@/lib/report-download-response";
import { apiErrorResponse } from "@/lib/api-error";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params,
      a = await activeArchiveByToken(token);
    if (!a?.filePath)
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    return reportDownloadResponse(request, a.filePath, a.fileName);
  } catch (e) {
    return apiErrorResponse(e, "report-archive:public-download");
  }
}
