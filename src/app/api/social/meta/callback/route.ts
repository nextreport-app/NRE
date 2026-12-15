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
    verifySocialState(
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
      for (const page of grant.pages)
        await tx.socialProperty.upsert({
          where: {
            connectionId_pageId: {
              connectionId: connection.id,
              pageId: page.id,
            },
          },
          create: {
            connectionId: connection.id,
            pageId: page.id,
            name: page.name,
            category: page.category,
            pageToken: encryptMetaToken(page.token),
            instagramId: page.instagramId,
            instagramUsername: page.instagramUsername,
          },
          update: {
            name: page.name,
            category: page.category,
            pageToken: encryptMetaToken(page.token),
            instagramId: page.instagramId,
            instagramUsername: page.instagramUsername,
          },
        });
      await tx.socialProperty.deleteMany({
        where: {
          connectionId: connection.id,
          pageId: { notIn: grant.pages.map((page) => page.id) },
        },
      });
    });
    return finish("social_connected=1");
  } catch {
    return finish("social_error=connection_failed");
  }
}
