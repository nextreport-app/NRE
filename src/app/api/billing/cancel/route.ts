import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { stopRenewal } from "@/lib/stop-renewal";
import { apiErrorResponse } from "@/lib/api-error";

/** Stop future renewal while preserving the paid-through period. */
export async function POST() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    await stopRenewal(session.user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiErrorResponse(err, "billing:cancel");
  }
}
