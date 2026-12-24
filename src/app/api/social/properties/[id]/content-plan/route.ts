import { oauthAppOrigin } from "@/lib/app-base-url";
import { recentCoachLessons } from "@/lib/social/coach-store";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { ServiceError } from "@/lib/service-error";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import {
  ownedSocialProperty,
  confirmSocialProperty,
  socialVersion,
} from "@/lib/social/service";
import { buildContentBrief } from "@/lib/social/content-brief";
import { contentPlanPrompt, parseContentPlan } from "@/lib/social/content-plan";
import type { SocialContent } from "@/lib/social/model";
import { aiKeysFromEnv, callAI } from "@/lib/ai/client";
export const maxDuration = 30;
const input = z
  .object({
    platform: z.enum(["facebook", "instagram"]),
    goal: z.enum(["discovery", "engagement", "website"]),
    business: z.string().trim().min(10).max(1000),
    contentIds: z
      .array(
        z
          .string()
          .regex(/^\d+(?:_\d+)?$/)
          .max(100),
      )
      .min(4)
      .max(100),
    referenceId: z
      .string()
      .regex(/^\d+(?:_\d+)?$/)
      .max(100),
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
    if (
      req.headers.get("origin") &&
      req.headers.get("origin") !== oauthAppOrigin(req.url)
    )
      throw new ServiceError(
        "Open this tool from your NextReport account.",
        403,
      );
    const parsed = input.safeParse(await req.json().catch(() => null));
    if (!parsed.success)
      throw new ServiceError(
        "Describe your business and choose a current content comparison.",
      );
    const data = parsed.data;
    const property = await ownedSocialProperty(
      (await params).id,
      session.user.id,
      data.platform,
    );
    const limited = await enforceRateLimit(
      "social-content-plan",
      session.user.id,
      10,
      3600,
    );
    if (limited) return limited;
    const rows = await prisma.socialContentObservation.findMany({
      where: {
        propertyId: property.id,
        platform: data.platform,
        externalId: { in: [...new Set(data.contentIds)] },
      },
      take: 100,
    });
    const items: SocialContent[] = [];
    for (const row of rows) {
      try {
        const saved = JSON.parse(row.payload);
        if (
          saved.sourceVersion === socialVersion(property) &&
          saved.item?.id === row.externalId &&
          saved.item.platform === data.platform &&
          saved.item.metrics
        )
          items.push(saved.item);
      } catch {
        /* An unreadable observation cannot support a recommendation. */
      }
    }
    const brief = buildContentBrief(items, data.goal);
    if (!brief.finding || brief.finding.post.id !== data.referenceId)
      throw new ServiceError(
        "The evidence changed or is not ready. Refresh content and review the comparison first.",
        409,
      );
    const lessons = await recentCoachLessons(
      property.id,
      session.user.id,
      data.platform,
      data.goal,
    );
    const text = await callAI(
      contentPlanPrompt({
        business: data.business,
        lessons,
        goal: data.goal,
        format: brief.finding.post.format,
        caption: brief.finding.post.caption,
      }),
      aiKeysFromEnv(),
    );
    const plan = parseContentPlan(text);
    if (!plan)
      throw new ServiceError(
        "The AI draft is unavailable right now. Your evidence and test brief are still available; try again later.",
        503,
      );
    await confirmSocialProperty(property);
    return NextResponse.json(
      { plan, lessonsUsed: lessons.length },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    const response = apiErrorResponse(error, "social:content-plan");
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
