import { saveSocialPages } from "@/lib/social/save-pages";
import { oauthAppOrigin } from "@/lib/app-base-url";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptMetaToken } from "@/lib/meta-token-storage";
import { getSubscriptionStatus } from "@/lib/subscription";
import {
  completeSocialOAuth,
  verifySocialState,
  SOCIAL_STATE_COOKIE,
} from "@/lib/social/oauth";
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.redirect(new URL("/login", oauthAppOrigin(req.url)));
  const finish = (query: string) => {
    const response = NextResponse.redirect(
      new URL(`/performance/social?${query}`, oauthAppOrigin(req.url)),
    );
    response.cookies.set(SOCIAL_STATE_COOKIE, "", {
      path: "/api/social/meta",
      maxAge: 0,
    });
    return response;
  };
  try {
    const connectionPurpose = verifySocialState(
      req.cookies.get(SOCIAL_STATE_COOKIE)?.value,
      req.nextUrl.searchParams.get("state"),
      session.user.id,
    );
    if (req.nextUrl.searchParams.has("error"))
      return finish("social_error=cancelled");
    const code = req.nextUrl.searchParams.get("code");
    if (!code) return finish("social_error=missing_code");
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
    });
    if (!user?.emailVerified || getSubscriptionStatus(user).isBlocked)
      return finish("social_error=access_required");
    const redirectUri = new URL(
        "/api/social/meta/callback",
        oauthAppOrigin(req.url),
      ).toString(),
      grant = await completeSocialOAuth(code, redirectUri);
    // Directly managed Pages remain usable with their Page permissions. Business
    // portfolio access is an additional discovery path, not a prerequisite for them.
    if (!grant.pages.length && connectionPurpose?.businessAccess && !grant.scopes.includes("business_management")) return finish("social_error=business_access_required");
    if (!grant.pages.length) return finish("social_error=no_pages");
    await prisma.$transaction(async (tx) => {
      const connection = await tx.socialConnection.upsert({
        where: {
          userId_externalUserId: {
            userId: session.user.id,
            externalUserId: grant.externalUserId,
          },
        },
        create: {
          userId: session.user.id,
          externalUserId: grant.externalUserId,
          displayName: grant.name,
          accessToken: encryptMetaToken(grant.token),
          tokenExpiresAt: grant.expiresAt,
          scopes: JSON.stringify(grant.scopes),
        },
        update: {
          displayName: grant.name,
          accessToken: encryptMetaToken(grant.token),
          tokenExpiresAt: grant.expiresAt,
          scopes: JSON.stringify(grant.scopes),
        },
      });
      await saveSocialPages(tx, connection.id, grant.pages);
    }, {maxWait:10000, timeout:60000});
    return finish("social_connected=1");
  } catch {
    return finish("social_error=connection_failed");
  }
}
