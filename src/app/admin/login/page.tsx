import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { adminAccess } from "@/lib/admin-access";
import { safeAuthRedirect } from "@/lib/safe-auth-redirect";
import { LoginForm } from "@/components/auth/login-form";
import { AuthPageLoading } from "@/components/auth/auth-page-shell";
export const metadata = {
  title: "Admin sign in",
  description: "Sign in to the NextReport admin workspace.",
  robots: { index: false, follow: false },
};
export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const params = await searchParams;
  const requested = safeAuthRedirect(params.callbackUrl);
  const target =
    requested === "/admin" || requested.startsWith("/admin/")
      ? requested
      : "/admin";
  const session = await auth();
  const access = await adminAccess(session);
  if (access === "allowed") redirect(target);
  return (
    <div className="nre-app-shell min-h-screen">
      <Suspense fallback={<AuthPageLoading />}>
        <LoginForm
          admin
          currentEmail={session?.user?.email}
          needsVerification={access === "unverified"}
        />
      </Suspense>
    </div>
  );
}
