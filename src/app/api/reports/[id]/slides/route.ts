import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readReportFile } from "@/lib/storage";
import { apiErrorResponse } from "@/lib/api-error";
import { reserveDriveExport, releaseDriveExport } from "@/lib/drive-export-guard";
import { GoogleDriveUploadRejectedError } from "@/lib/google-drive-errors";
import { ServiceError } from "@/lib/service-error";
import {
  GOOGLE_DRIVE_SCOPE,
  getFreshGoogleAccessToken,
  shareFilePublicly,
  uploadPptxAsGoogleSlides,
} from "@/lib/google-drive";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const report = await prisma.report.findUnique({ where: { id }, include: { client: true } });
    if (!report || report.client.userId !== session.user.id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (report.requiresApproval && !report.approvedAt) return NextResponse.json({error:"Approve this scheduled draft before sharing or exporting to Drive."},{status:409});
    if (report.status !== "COMPLETE" || !report.filePath) {
      return NextResponse.json({ error: "Report is not ready yet." }, { status: 409 });
    }

    const input = z.object({ shareByLink: z.boolean().default(false) }).safeParse(
      req.body ? await req.json().catch(() => null) : {},
    );
    if (!input.success) return NextResponse.json({ error: "Invalid sharing choice." }, { status: 400 });
    const { shareByLink } = input.data;
    // Already created for this report — return the existing link instead of
    // uploading a duplicate file to the user's Drive on every click.
    if (report.slidesUrl) {
      return NextResponse.json({ url: report.slidesUrl, existing: true });
    }

    const googleAccount = await prisma.account.findFirst({
      where: { userId: session.user.id, provider: "google" },
    });

    if (!googleAccount?.refresh_token || !googleAccount.scope?.includes(GOOGLE_DRIVE_SCOPE)) {
      return NextResponse.json(
        {
          error: "google_drive_not_connected",
          message: "Connect Google Drive to create a Google Slides link.",
        },
        { status: 400 },
      );
    }

    const reservation = await reserveDriveExport({ userId: session.user.id, reportId: report.id, folderId: "root", filePath: report.filePath, fileName: report.fileName });
    let providerMayHaveWritten = false;
    try {
      const accessToken = await getFreshGoogleAccessToken(googleAccount.refresh_token);
      const pptxBuffer = await readReportFile(report.filePath);
      const fileName = report.fileName?.replace(/\.pptx$/i, "") || `NextReport - ${report.id}`;

      providerMayHaveWritten = true;
      const { id: fileId, webViewLink } = await uploadPptxAsGoogleSlides(accessToken, pptxBuffer, fileName);
      if (shareByLink) await shareFilePublicly(accessToken, fileId);

      const slidesUrl = webViewLink || `https://docs.google.com/presentation/d/${fileId}/edit`;
      if(report.requiresApproval){
        const updated=await prisma.report.updateMany({where:{id:report.id,filePath:report.filePath,summaryJson:report.summaryJson,approvedAt:{not:null}},data:{slidesUrl: shareByLink ? slidesUrl : null}});
        if(!updated.count)return NextResponse.json({error:"The report changed during export. Review and export the current version again."},{status:409});
      }else await prisma.report.update({where:{id:report.id},data:{slidesUrl: shareByLink ? slidesUrl : null}});

      return NextResponse.json({ url: slidesUrl, shareByLink });
    } catch (error) {
      if (error instanceof GoogleDriveUploadRejectedError && error.definitelyRejected) providerMayHaveWritten = false;
      if (providerMayHaveWritten) throw new ServiceError("We could not confirm the Drive save. Check Google Drive before trying again.", 503);
      throw error;
    } finally {
      if (!providerMayHaveWritten) await releaseDriveExport(reservation).catch(() => {});
    }
  } catch (err) {
    return apiErrorResponse(err, "reports:slides");
  }
}
