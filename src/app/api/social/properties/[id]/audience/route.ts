import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { apiErrorResponse } from "@/lib/api-error";
import { decryptMetaToken } from "@/lib/meta-token-storage";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import {
  ownedSocialProperty,
  confirmSocialProperty,
} from "@/lib/social/service";
import { socialGraph, SocialGraphError } from "@/lib/social/graph";
import { count } from "@/lib/social/model";
const input = z
  .object({
    platform: z.literal("instagram"),
    breakdown: z.enum(["country", "age", "gender"]),
  })
  .strict();
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = input.safeParse(await req.json().catch(() => null));
  if (!body.success)
    return NextResponse.json(
      { error: "Choose a valid Instagram audience breakdown." },
      { status: 400 },
    );
  try {
    const property = await ownedSocialProperty(
        (await params).id,
        session.user.id,
        "instagram",
      ),
      limited = await enforceRateLimit(
        "social-audience",
        session.user.id,
        6,
        60,
      );
    if (limited) return limited;
    const raw = await socialGraph(
      `${property.instagramId}/insights`,
      {
        metric: "follower_demographics",
        period: "lifetime",
        metric_type: "total_value",
        timeframe: "last_30_days",
        breakdown: body.data.breakdown,
      },
      decryptMetaToken(property.pageToken),
    );
    const metric = Array.isArray(raw.data)
        ? raw.data.find((value) => value?.name === "follower_demographics")
        : null,
      groups = metric?.total_value?.breakdowns;
    const group = Array.isArray(groups)
      ? groups.find(
          (value) =>
            Array.isArray(value.dimension_keys) &&
            value.dimension_keys.length === 1 &&
            value.dimension_keys[0] === body.data.breakdown,
        )
      : null;
    const result: { label: string; value: number }[] = [];
    if (Array.isArray(group?.results))
      for (const row of group.results) {
        if (
          !Array.isArray(row.dimension_values) ||
          row.dimension_values.length !== 1 ||
          typeof row.dimension_values[0] !== "string" ||
          count(row.value) === null
        )
          continue;
        result.push({
          label: row.dimension_values[0].slice(0, 100),
          value: Number(row.value),
        });
      }
    await confirmSocialProperty(property);
    return NextResponse.json(
      {
        available: result.length > 0,
        breakdown: body.data.breakdown,
        rows: result.sort((a, b) => b.value - a.value).slice(0, 10),
        fetchedAt: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (
      error instanceof SocialGraphError &&
      ["permission", "unsupported"].includes(error.kind)
    )
      return NextResponse.json(
        {
          available: false,
          rows: [],
          reason:
            "Meta has not made this audience breakdown available for this account.",
        },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    return apiErrorResponse(error, "social:audience");
  }
}
