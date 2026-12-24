import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { AuthPageLoading } from "@/components/auth/auth-page-shell";
import { redirectSignedIn, type EntryPageProps } from "@/lib/redirect-signed-in";

export default async function LoginPage(props: EntryPageProps) {
  await redirectSignedIn(props);
  return <Suspense fallback={<AuthPageLoading />}><LoginForm /></Suspense>;
}
