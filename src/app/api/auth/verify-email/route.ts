import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { verifyEmailToken } from "@/lib/email-verification";
import { enforceRateLimit, requestAddress } from "@/lib/usage-rate-limit";
import { apiErrorResponse } from "@/lib/api-error";
export async function POST(req: Request) {
  const throttle = await enforceRateLimit("email-verify", requestAddress(req), 30, 600);
  if (throttle) return throttle;
  try {
    const body = await req.json().catch(() => null);
    const invalid = () => NextResponse.json({
      error: "Verification link is invalid or expired. Use the newest email or log in to request another.",
    }, { status: 400 });
    if (typeof body?.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token)) return invalid();
    const viewer = await auth();
    const session = await verifyEmailToken(body.token, viewer?.user?.id);
    if (!session) return invalid();
    return NextResponse.json({ ok: true, session });
  } catch (err) { return apiErrorResponse(err, "auth:verify-email"); }
}
