import { handlers } from "@/lib/auth";
import { withoutSessionRefresh } from "@/lib/passive-session";
import type { NextRequest } from "next/server";

function handle(method: "GET" | "POST") {
  return async (request: NextRequest) => {
    const response = await handlers[method](request);
    // SessionProvider also reads the session directly, outside the proxy's
    // own response. Leave sign-in, OAuth callbacks and sign-out untouched.
    return /^\/api\/auth\/session(?:\/|$)/.test(request.nextUrl.pathname)
      ? withoutSessionRefresh(response)
      : response;
  };
}

export const GET = handle("GET");
export const POST = handle("POST");
