import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { apiErrorResponse } from "@/lib/api-error";
import { ServiceError } from "@/lib/service-error";
import { rangeInput, socialRange } from "@/lib/social/model";
import { ownedSocialProperty, loadSocialContent } from "@/lib/social/service";
export const maxDuration = 180;
const input = rangeInput
  .extend({
    cursor: z.string().min(1).max(10000).optional(),
    stories: z.boolean().default(false),
  })
  .strict();
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = input.safeParse(await req.json().catch(() => null));
    if (!body.success) throw new ServiceError("Choose valid content options.");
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
      data = await loadSocialContent(
        property,
        body.data.platform,
        range,
        body.data,
      );
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error, "social:content");
  }
}
