import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { adminAccess } from "@/lib/admin-access";
import { reportDownloadResponse } from "@/lib/report-download-response";
import { readReportFile } from "@/lib/storage";
import { renderAgencyTemplatePreview } from "@/lib/agency-templates/preview";
import { apiErrorResponse } from "@/lib/api-error";
export const maxDuration = 120;
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const admin = (await adminAccess(session)) === "allowed";
    const item = await prisma.templateConversionRequest.findFirst({
      where: {
        id,
        ...(admin
          ? {}
          : { userId: session.user.id, status: { not: "REMOVED" } }),
      },
      include: { mappedTemplate: true },
    });
    if (!item)
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    const kind = new URL(req.url).searchParams.get("kind") ?? "source";
    if (kind !== "source" && !admin && item.status !== "APPROVED")
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (kind === "qa") {
      if (!admin || !item.mappedTemplate)
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      const reportType =
        new URL(req.url).searchParams.get("reportType") ?? "WEEKLY";
      if (
        !["WEEKLY", "MONTHLY", "DAILY", "COMPARISON", "STRESS"].includes(
          reportType,
        )
      )
        return NextResponse.json(
          { error: "Invalid sample type." },
          { status: 400 },
        );
      const bytes = await renderAgencyTemplatePreview(
        await readReportFile(item.mappedTemplate.filePath),
        item.mappedTemplate.baseVariant,
        reportType as "WEEKLY" | "MONTHLY" | "DAILY" | "COMPARISON" | "STRESS",
      );
      return new NextResponse(new Uint8Array(bytes), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          "Content-Disposition": `attachment; filename="Template-QA-${reportType}.pptx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    const path =
      kind === "preview"
        ? item.mappedTemplate?.previewPath
        : kind === "mapped"
          ? item.mappedTemplate?.filePath
          : kind === "source"
            ? item.sourcePath
            : null;
    if (!path)
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    return reportDownloadResponse(
      req,
      path,
      kind === "source"
        ? "Original-template.pptx"
        : kind === "preview"
          ? "Converted-template-sample.pptx"
          : "Converted-template.pptx",
    );
  } catch (error) {
    return apiErrorResponse(error, "template-conversions:download");
  }
}
