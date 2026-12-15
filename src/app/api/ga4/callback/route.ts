import { oauthAppOrigin } from "@/lib/app-base-url";
import { persistOAuthProvider, providerScopeCookie, providerOAuthReturn, providerOAuthContext } from "@/lib/client-provider-oauth";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  exchangeGa4AuthCode,
  fetchGa4AccountEmail,
  GA4_OAUTH_STATE_COOKIE,
} from "@/lib/ga4-api";

function redirectToAccount(req: NextRequest, query: string) {
  return NextResponse.redirect(providerOAuthReturn(req, "ga4", query));
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.redirect(new URL("/login", oauthAppOrigin(req.url)));

  const url = new URL(req.url);
  const expectedState = req.cookies.get(GA4_OAUTH_STATE_COOKIE)?.value;

  const clearStateCookie = (res: NextResponse) => {
    res.cookies.set(GA4_OAUTH_STATE_COOKIE, "", { maxAge: 0, path: "/" });
    res.cookies.set(`${GA4_OAUTH_STATE_COOKIE}_pkce`, "", { maxAge: 0, path: "/" });
    res.cookies.set(providerScopeCookie("ga4"), "", { maxAge: 0, path: "/" });
    return res;
  };

  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return clearStateCookie(redirectToAccount(req, `?ga4_error=${encodeURIComponent(oauthError)}`));
  }

  const state = url.searchParams.get("state");
  if (!state || !expectedState || state !== expectedState) {
    return clearStateCookie(redirectToAccount(req, "?ga4_error=invalid_state"));
  }

  const pkce = req.cookies.get(`${GA4_OAUTH_STATE_COOKIE}_pkce`)?.value;
  const verifier = pkce?.startsWith(`${session.user.id}:`) ? pkce.slice(session.user.id.length + 1) : null;
  if (!verifier) return clearStateCookie(redirectToAccount(req, "?ga4_error=invalid_state"));

  const code = url.searchParams.get("code");
  if (!code) {
    return clearStateCookie(redirectToAccount(req, "?ga4_error=missing_code"));
  }

  try {
    providerOAuthContext(req, "ga4", session.user.id);
    const redirectUri = new URL("/api/ga4/callback", oauthAppOrigin(req.url)).toString();
    const tokens = await exchangeGa4AuthCode(code, redirectUri, verifier);

    if (!tokens.refresh_token) {
      return clearStateCookie(redirectToAccount(req, "?ga4_error=no_refresh_token"));
    }

    const email = await fetchGa4AccountEmail(tokens.access_token);

    await persistOAuthProvider(req, "ga4", session.user.id, {
        ga4Enabled: true,
        ga4AccessToken: tokens.access_token,
        ga4RefreshToken: tokens.refresh_token,
        ga4ConnectedEmail: email,
    });

    return clearStateCookie(redirectToAccount(req, "?ga4_connected=1#ga4"));
  } catch (err) {
    console.error("[api:ga4:callback] failed:", err);
    return clearStateCookie(redirectToAccount(req, "?ga4_error=connection_failed"));
  }
}
