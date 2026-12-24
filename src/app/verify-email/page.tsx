"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AuthPageLoading, AuthPageShell } from "@/components/auth/auth-page-shell";
import { SwitchAccountButton } from "@/components/auth/switch-account-button";
import type { VerificationSession } from "@/lib/email-verification";

const success = {
  matching: "You’re signed in to the account you just verified.",
  different: "This browser is signed in to a different account. To use the verified email, sign out here or log in with it in a private window.",
  "signed-out": "Log in with the email you just verified.",
};

function VerifyForm({ token }: { token: string | null }) {
  const [session, setSession] = useState<VerificationSession | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function verify() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = await res.json();
      if (!res.ok || !body.ok) {
        setError(body.error || "Could not verify your email.");
        return;
      }
      // A reply from an older server cannot establish which workspace is active.
      setSession(body.session === "matching" || body.session === "different" ? body.session : "signed-out");
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthPageShell
      title={session ? "Email verified" : "Verify your email"}
      subtitle={session ? "You can now add clients and create reports." : "Confirm your email to start creating client reports."}
    >
      <p role="status" className="mb-4 text-sm text-ink-secondary">
        {session ? success[session] : token ? error : "This link is incomplete. Open the newest verification email or log in to request another."}
      </p>
      {!session && token && (
        <button type="button" disabled={busy} onClick={verify}
          className="w-full rounded-md bg-accent px-4 py-3 font-medium text-navy disabled:opacity-50">
          {busy ? "Verifying…" : "Verify email"}
        </button>
      )}
      {session === "different" && <SwitchAccountButton />}
      {session === "matching" && (
        <Link href="/clients" prefetch={false} className="font-medium text-accent hover:underline">Continue to your workspace →</Link>
      )}
      {(session === "signed-out" || error || !token) && (
        <Link href="/login?from=verification" prefetch={false} className="mt-4 block font-medium text-accent hover:underline">Log in →</Link>
      )}
    </AuthPageShell>
  );
}

function VerificationLink() {
  const token = useSearchParams().get("token");
  return <VerifyForm key={token} token={token} />;
}

export default function VerifyEmailPage() {
  return <Suspense fallback={<AuthPageLoading />}><VerificationLink /></Suspense>;
}
