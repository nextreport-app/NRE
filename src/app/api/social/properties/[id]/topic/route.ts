import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { ServiceError } from "@/lib/service-error";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { ownedSocialProperty } from "@/lib/social/service";
const input = z
  .object({
    platform: z.enum(["facebook", "instagram"]),
    contentId: z
      .string()
      .regex(/^\d+(?:_\d+)?$/)
      .max(100),
    topic: z.string().trim().max(64),
  })
  .strict();
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = input.safeParse(await req.json().catch(() => null));
    if (!body.success) throw new ServiceError("Choose a short content theme.");
    const limited = await enforceRateLimit(
      "social-topic",
      session.user.id,
      30,
      60,
    );
    if (limited) return limited;
    const property = await ownedSocialProperty(
        (await params).id,
        session.user.id,
        body.data.platform,
      ),
      owned = await prisma.socialContentObservation.findUnique({
        where: {
          propertyId_platform_externalId: {
            propertyId: property.id,
            platform: body.data.platform,
            externalId: body.data.contentId,
          },
        },
      });
    if (!owned)
      throw new ServiceError("Load this content before labeling it.", 404);
    const value = {
      propertyId: property.id,
      platform: body.data.platform,
      externalId: body.data.contentId,
    };
    await prisma.socialContentTopic.upsert({
      where: { propertyId_platform_externalId: value },
      create: { ...value, topic: body.data.topic },
      update: { topic: body.data.topic },
    });
    return NextResponse.json(
      { topic: body.data.topic },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "social:topic");
  }
}
