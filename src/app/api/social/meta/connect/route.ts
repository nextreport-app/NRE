import { oauthAppOrigin } from "@/lib/app-base-url";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSubscriptionStatus } from "@/lib/subscription";
import { socialOAuthStart, SOCIAL_STATE_COOKIE } from "@/lib/social/oauth";
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.redirect(new URL("/login", oauthAppOrigin(req.url)));
  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!user?.emailVerified || getSubscriptionStatus(user).isBlocked)
    return NextResponse.redirect(
      new URL("/performance/social?social_error=access_required", oauthAppOrigin(req.url)),
    );
  try {
    const redirectUri = new URL(
        "/api/social/meta/callback",
        oauthAppOrigin(req.url),
      ).toString(),
      flow = socialOAuthStart(session.user.id, redirectUri, req.nextUrl.searchParams.get("business") === "1"),
      response = NextResponse.redirect(flow.url);
    response.cookies.set(SOCIAL_STATE_COOKIE, flow.cookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/social/meta",
      maxAge: 600,
    });
    return response;
  } catch {
    return NextResponse.redirect(
      new URL("/performance/social?social_error=not_configured", oauthAppOrigin(req.url)),
    );
  }
}
