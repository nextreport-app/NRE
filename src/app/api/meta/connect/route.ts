import { oauthAppOrigin } from "@/lib/app-base-url";
import {leadsEnabled} from "@/lib/meta-leads/config";
import { bindProviderOAuth } from "@/lib/client-provider-oauth";
import { META_OAUTH_RETURN_COOKIE, safeMetaOAuthReturnTo } from "@/lib/meta-oauth-return";
import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { buildMetaConnectUrl, META_OAUTH_STATE_COOKIE } from "@/lib/meta-api";

const STATE_COOKIE_MAX_AGE_SECONDS = 600;

/** Starts the account settings "Connect Meta Ads" OAuth flow. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.redirect(new URL("/login", oauthAppOrigin(req.url)));

  if (!process.env.META_APP_ID?.trim() || !process.env.META_APP_SECRET?.trim()) {
    return NextResponse.redirect(new URL("/account?meta_ads_error=not_configured", oauthAppOrigin(req.url)));
  }

  const leads=req.nextUrl.searchParams.get("feature")==="leads";
  if(leads&&!leadsEnabled())return NextResponse.redirect(new URL("/account?meta_ads_error=leads_not_available", oauthAppOrigin(req.url)));
  const state = randomBytes(24).toString("hex");
  const redirectUri = new URL("/api/meta/callback", oauthAppOrigin(req.url)).toString();
  const authUrl = buildMetaConnectUrl(redirectUri, state, leads);

  const res = NextResponse.redirect(authUrl);
  res.cookies.set(META_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: STATE_COOKIE_MAX_AGE_SECONDS,
    path: "/",
  });
  const returnTo = safeMetaOAuthReturnTo(req.nextUrl.searchParams.get("returnTo"));
  res.cookies.set(META_OAUTH_RETURN_COOKIE, returnTo ?? "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: returnTo ? STATE_COOKIE_MAX_AGE_SECONDS : 0, path: "/" });
  return bindProviderOAuth(req, res, "meta", session.user.id, state);
}
