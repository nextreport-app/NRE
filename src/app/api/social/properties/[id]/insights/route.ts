import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { apiErrorResponse } from "@/lib/api-error";
import { ServiceError } from "@/lib/service-error";
import { rangeInput, socialRange } from "@/lib/social/model";
import { ownedSocialProperty, loadSocialOverview } from "@/lib/social/service";
export const maxDuration = 180;
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = rangeInput.safeParse(await req.json().catch(() => null));
    if (!body.success)
      throw new ServiceError("Choose a valid platform and reporting range.");
    let range;
    try {
      range = socialRange(body.data);
    } catch (error) {
      throw new ServiceError(
        error instanceof Error ? error.message : "Choose valid dates.",
      );
    }
    const property = await ownedSocialProperty(
        (await params).id,
        session.user.id,
        body.data.platform,
      ),
      data = await loadSocialOverview(
        property,
        body.data.platform,
        range,
        body.data.force,
      );
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error, "social:insights");
  }
}
