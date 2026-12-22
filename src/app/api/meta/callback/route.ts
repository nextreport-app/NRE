import { facebookIdentityLabel } from "@/lib/facebook-identity";
import { oauthAppOrigin } from "@/lib/app-base-url";
import { persistOAuthProvider, providerScopeCookie, providerOAuthReturn, providerOAuthContext } from "@/lib/client-provider-oauth";
import { META_OAUTH_RETURN_COOKIE } from "@/lib/meta-oauth-return";
import { NextRequest, NextResponse } from "next/server";
import { encryptMetaToken } from "@/lib/meta-token-storage";
import { auth } from "@/lib/auth";
import {
  exchangeForLongLivedToken,
  exchangeMetaAuthCode,
  fetchMetaUserProfile,
  META_OAUTH_STATE_COOKIE,
} from "@/lib/meta-api";

function redirectToAccount(req: NextRequest, query: string) {
  return NextResponse.redirect(providerOAuthReturn(req, "meta", query));
}

/** Completes the "Connect Meta Ads" OAuth flow started by /api/meta/connect. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.redirect(new URL("/login", oauthAppOrigin(req.url)));

  const url = new URL(req.url);
  const expectedState = req.cookies.get(META_OAUTH_STATE_COOKIE)?.value;

  const clearStateCookie = (res: NextResponse) => {
    res.cookies.set(META_OAUTH_STATE_COOKIE, "", { maxAge: 0, path: "/" });
    res.cookies.set(META_OAUTH_RETURN_COOKIE, "", { maxAge: 0, path: "/" });
    res.cookies.set(providerScopeCookie("meta"), "", { maxAge: 0, path: "/" });
    return res;
  };

  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return clearStateCookie(redirectToAccount(req, `?meta_ads_error=${encodeURIComponent(oauthError)}`));
  }

  const state = url.searchParams.get("state");
  if (!state || !expectedState || state !== expectedState) {
    return clearStateCookie(redirectToAccount(req, "?meta_ads_error=invalid_state"));
  }

  const code = url.searchParams.get("code");
  if (!code) {
    return clearStateCookie(redirectToAccount(req, "?meta_ads_error=missing_code"));
  }

  try {
    providerOAuthContext(req, "meta", session.user.id);
    const redirectUri = new URL("/api/meta/callback", oauthAppOrigin(req.url)).toString();
    const shortLived = await exchangeMetaAuthCode(code, redirectUri);
    const longLived = await exchangeForLongLivedToken(shortLived.access_token);
    const profile = await fetchMetaUserProfile(longLived.access_token);

    const expiresIn = longLived.expires_in ?? 60 * 24 * 60 * 60;
    const tokenExpiresAt = new Date(Date.now() + expiresIn * 1000);

    await persistOAuthProvider(req, "meta", session.user.id, {
        metaAdsEnabled: true,
        metaAccessToken: encryptMetaToken(longLived.access_token),
        metaTokenExpiresAt: tokenExpiresAt,
        metaConnectedUserId: profile.id,
        metaConnectedName: facebookIdentityLabel(profile),
    });

    return clearStateCookie(redirectToAccount(req, "?meta_ads_connected=1"));
  } catch (err) {
    console.error("[api:meta:callback] failed:", err);
    return clearStateCookie(redirectToAccount(req, "?meta_ads_error=connection_failed"));
  }
}
