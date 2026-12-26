import { isDeferredReportingPath, DEFERRED_LAUNCH_NOTICE } from "@/lib/meta-launch-scope";
import { oauthAppOrigin } from "@/lib/app-base-url";
import NextAuth, { type NextAuthRequest } from "next-auth";
import { NextResponse, type NextMiddleware, type NextFetchEvent } from "next/server";
import { withoutSessionRefresh } from "@/lib/passive-session";
import authConfig from "@/lib/auth.config";
import { isCronBearerAuthorized, isInternalWorkerPath } from "@/lib/internal-cron-auth";

const PUBLIC_PATHS = [
  "/",
  "/login",
  "/admin/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/privacy",
  "/data-deletion",
  "/terms",
  "/contact",
  "/feedback",
  "/book-demo",
  "/about",
  "/pricing",
  "/help/download",
  "/help/metrics",
  "/help/objectives",
  "/download",
  "/opengraph-image",
  "/how-it-works",
  "/case-studies",
  "/sitemap.xml",
  "/robots.txt",
  // Internal design preview, not linked from anywhere — accessible directly
  // by URL without logging in, same as the other public marketing pages.
  "/light-preview",
];

const { auth } = NextAuth(authConfig);

const checkAccess = auth((req: NextAuthRequest, _event: NextFetchEvent) => {
  const { pathname } = req.nextUrl;

  if (isDeferredReportingPath(pathname)) {
    return NextResponse.json({ error: DEFERRED_LAUNCH_NOTICE, code: "REPORTING_COMING_SOON" }, { status: 503 });
  }

  // Crawlers must receive XML/text — never redirect sitemap or robots to login.
  if (pathname === "/sitemap.xml" || pathname === "/robots.txt") {
    return NextResponse.next();
  }

  // This exact service endpoint uses its own read-only bearer credential in the
  // route handler. Let it return JSON 401/503 instead of a browser login redirect.
  if (["/api/internal/quality-incidents", "/api/internal/quality-recovery"].includes(pathname)) return NextResponse.next();

  // Internal workers use their endpoint-scoped bearer credential, not a session cookie.
  // Must pass through before the login redirect or workers receive HTML and never run.
  if (isInternalWorkerPath(pathname)) {
    if (isCronBearerAuthorized(req)) return NextResponse.next();
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isPublic =
    PUBLIC_PATHS.some((p) => pathname === p) ||
    pathname.startsWith("/api/auth") || pathname === "/verify-email" ||
    // Public read-only report share pages (/r/[shareToken]) — see
    // app/r/[token]/page.tsx. Anyone with the unguessable token can open
    // these without logging in; the page itself does its own
    // token-not-found/not-COMPLETE 404 handling, not this middleware.
    pathname.startsWith("/r/") ||
    // The share page's own "Download PPTX" button (api/r/[token]/download) —
    // same trust boundary as the page itself (the shareToken), not a
    // session cookie.
    pathname.startsWith("/api/r/") ||
    // Razorpay calls this server-to-server with no NextAuth session — it
    // authenticates itself via its own HMAC webhook signature instead (see
    // api/payments/webhook/route.ts), not a session cookie. A session-based
    // 401/redirect here would make every real webhook delivery fail before
    // that check even runs.
    pathname === "/api/payments/webhook" ||
    pathname === "/api/email/webhook" || // Resend verifies the signed raw request in this route.
    // No longer linked from /pricing (Razorpay now handles USD checkout
    // directly there too — see components/subscribe-button.tsx), but the
    // route itself is left in place rather than removed outright; still
    // public/no-auth since anonymous visitors are what it was ever for.
    pathname === "/api/waitlist" ||
    // The /contact form (public page) is filled out by anonymous visitors
    // too — same reasoning as /api/waitlist above.
    pathname === "/api/contact" ||
    pathname === "/api/book-demo" ||
    pathname === "/api/public/social-proof" ||
    pathname === "/api/public/performance" ||
    // Meta-required data deletion callback — server-to-server POST with
    // signed_request, no NextAuth session (see api/meta/data-deletion).
    pathname === "/api/meta/data-deletion" ||
    pathname === "/api/social/meta/data-deletion" ||
    pathname === "/api/social/meta/deauthorize";

  // Unknown document URLs must reach Next's genuine 404, not a login redirect.
  const protectedPath = ["/clients", "/compass", "/performance", "/overview", "/websites", "/reports", "/account", "/billing", "/support", "/admin", "/dashboard"].some(path => pathname === path || pathname.startsWith(`${path}/`)) || pathname.startsWith("/api/");
  if (!req.auth && !isPublic && protectedPath) {
    const loginUrl = new URL(pathname === "/admin" || pathname.startsWith("/admin/") ? "/admin/login" : "/login", oauthAppOrigin(req.url));
    loginUrl.searchParams.set("callbackUrl", pathname + req.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  // Login and signup check the current server session before redirecting.
  // This proxy cannot detect tokens revoked by a password reset.
  return NextResponse.next();
});

// Filter the wrapper's session refresh after Auth.js builds the response.
// The downstream auth handlers still issue and remove their own cookies.
const proxy: NextMiddleware = (request, event) => {
  // An anonymous visit to an exact public page cannot have a session to
  // refresh or clear. Signed-in visits and every protected route still run
  // the original checks, including the page's own server-side validation.
  if ((request.method === "GET" || request.method === "HEAD") &&
      PUBLIC_PATHS.includes(request.nextUrl.pathname) && !request.headers.has("cookie")) {
    return NextResponse.next();
  }
  const result = checkAccess(request, event);
  return result instanceof Promise
    ? result.then(withoutSessionRefresh)
    : withoutSessionRefresh(result);
};
export default proxy;

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap\\.xml|robots\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
