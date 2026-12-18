import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { apiErrorResponse } from "@/lib/api-error";
import { oauthAppOrigin } from "@/lib/app-base-url";
import { clientDeliveryWriteSchema } from "@/lib/client-delivery-profile/model";
import {
  getClientDeliveryProfile,
  saveClientDeliveryProfile,
} from "@/lib/client-delivery-profile/service";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
type Context = { params: Promise<{ id: string }> };
const headers = { "Cache-Control": "private, no-store" };
export async function GET(_request: Request, { params }: Context) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    return NextResponse.json(
      { profile: await getClientDeliveryProfile(id, session.user.id) },
      { headers },
    );
  } catch (e) {
    return apiErrorResponse(e, "client-delivery-profile:read");
  }
}
export async function POST(request: Request, { params }: Context) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== oauthAppOrigin(request.url))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const parsed = clientDeliveryWriteSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success)
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Check the delivery settings.",
        },
        { status: 400 },
      );
    const limit = await enforceRateLimit(
      "client-delivery-profile",
      session.user.id,
      30,
      60,
    );
    if (limit) return limit;
    const { id } = await params;
    return NextResponse.json(
      {
        profile: await saveClientDeliveryProfile(
          id,
          session.user.id,
          parsed.data.settings,
          parsed.data.expectedVersion,
        ),
      },
      { headers },
    );
  } catch (e) {
    return apiErrorResponse(e, "client-delivery-profile:save");
  }
}
