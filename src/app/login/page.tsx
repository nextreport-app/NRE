import { Suspense } from "react";
import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import { AuthPageLoading, AuthPageShell } from "@/components/auth/auth-page-shell";
import { SwitchAccountButton } from "@/components/auth/switch-account-button";
import { publicPageSession } from "@/lib/public-page-session";
import { redirectSignedIn, type EntryPageProps } from "@/lib/redirect-signed-in";

export default async function LoginPage(props: EntryPageProps) {
  const { reset, from } = await props.searchParams;
  // A link opened from an inbox can belong to someone other than the
  // authenticated viewer. Never silently take that viewer into a workspace.
  if (reset === "1" || from === "welcome" || from === "verification") {
    const session = await publicPageSession();
    if (session?.user?.id) {
      const resetting = reset === "1";
      return (
        <AuthPageShell
          title={resetting ? "Password updated" : "Check your account"}
          subtitle={resetting
            ? "To log in with your new password, sign out here or open a private window."
            : "Check that the signed-in account matches the address that received the email."}
        >
          <p className="mb-4 text-sm text-ink-secondary">
            This browser is signed in{session.user.email && <> as <strong className="break-all">{session.user.email}</strong></>}.
          </p>
          <SwitchAccountButton keepReset={resetting} />
          {!resetting && (
            <Link href="/clients" prefetch={false} className="mt-4 block text-center text-sm font-medium text-accent hover:underline">
              Continue with the signed-in account →
            </Link>
          )}
        </AuthPageShell>
      );
    }
  } else {
    await redirectSignedIn(props);
  }
  return <Suspense fallback={<AuthPageLoading />}><LoginForm /></Suspense>;
}
