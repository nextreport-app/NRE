import { REPORT_COPY_MANAGEMENT_ENABLED } from "@/lib/report-archives/features";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { oauthAppOrigin } from "@/lib/app-base-url";
import { apiErrorResponse } from "@/lib/api-error";
import { preserveReviewedReport } from "@/lib/report-archives/service";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
export const maxDuration = 300;
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== oauthAppOrigin(request.url))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  if (!REPORT_COPY_MANAGEMENT_ENABLED) return NextResponse.json({error:"Manual report copies are not available."},{status:404});
  try {
    const body = z
      .object({ expectedDigest: z.string().regex(/^[a-f0-9]{64}$/) })
      .strict()
      .safeParse(await request.json().catch(() => null));
    if (!body.success)
      return NextResponse.json(
        { error: "Review the current report before preserving it." },
        { status: 400 },
      );
    const rate = await enforceRateLimit(
      "report-preserve",
      session.user.id,
      20,
      60,
    );
    if (rate) return rate;
    const { id } = await params;
    return NextResponse.json(
      await preserveReviewedReport(
        id,
        session.user.id,
        body.data.expectedDigest,
      ),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiErrorResponse(e, "report-archive:preserve");
  }
}
