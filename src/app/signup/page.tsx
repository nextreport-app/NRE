import { SignupForm } from "@/components/auth/signup-form";
import { redirectSignedIn, type EntryPageProps } from "@/lib/redirect-signed-in";

export default async function SignupPage(props: EntryPageProps) {
  await redirectSignedIn(props);
  return <SignupForm />;
}
