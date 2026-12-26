import { redirect } from "next/navigation";
import { publicPageSession } from "@/lib/public-page-session";
import { safeAuthRedirect } from "@/lib/safe-auth-redirect";

export type EntryPageProps = {
  searchParams: Promise<{
    callbackUrl?: string | string[];
    reset?: string | string[];
    from?: string | string[];
  }>;
};

// A signed token may predate a password reset. Only the server session checks
// the current account version, just as it does in the workspace layout.
export async function redirectSignedIn({ searchParams }: EntryPageProps) {
  const session = await publicPageSession();
  if (!session?.user?.id) return;
  const { callbackUrl } = await searchParams;
  // A relative path stays on the public origin behind the reverse proxy.
  redirect(safeAuthRedirect(Array.isArray(callbackUrl) ? callbackUrl[0] : callbackUrl));
}
