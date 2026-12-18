import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { ownedArchive } from "@/lib/report-archives/service";
import { reportBrandingFromShareJson } from "@/lib/report-branding";
import { readLogoFile } from "@/lib/storage";
import {
  contentTypeForLogoFormat,
  detectLogoFormat,
} from "@/lib/logo-processing";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params,
    a = await ownedArchive(id, session.user.id);
  if (!a?.summaryJson)
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const branding = reportBrandingFromShareJson(JSON.parse(a.summaryJson));
    if (branding.mode !== "agency" || !branding.agencyLogoUrl)
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    const bytes = await readLogoFile(branding.agencyLogoUrl),
      format = detectLogoFormat(bytes);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": format
          ? contentTypeForLogoFormat(format)
          : "application/octet-stream",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":"default-src 'none'; sandbox",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
