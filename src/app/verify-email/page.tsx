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
  const [unusable, setUnusable] = useState(!token);

  async function verify() {
    if (busy || unusable || session) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      // A rejected single-use link cannot be retried. Keep retry available for transient failures.
      if (res.status === 400) {
        setUnusable(true);
        return;
      }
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

  if (unusable) {
    return (
      <AuthPageShell
        title={token ? "This link is no longer valid" : "This link is incomplete"}
        subtitle="Check Account settings in the browser where you signed up."
      >
        <p role="status" className="mb-4 text-sm text-ink-secondary">
          If your email is already verified, you’re done. Otherwise, open the newest verification email or request a new link from that account.
        </p>
        <Link href="/login?from=verification" prefetch={false} className="font-medium text-accent hover:underline">Log in →</Link>
      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell
      title={session ? "Email verified" : "Verify your email"}
      subtitle={session ? "You can now add clients and create reports." : "Confirm your email to start creating client reports."}
    >
      <p role="status" className="mb-4 text-sm text-ink-secondary">
        {session ? success[session] : error}
      </p>
      {!session && (
        <button type="button" disabled={busy} onClick={verify}
          className="w-full rounded-md bg-accent px-4 py-3 font-medium text-navy disabled:opacity-50">
          {busy ? "Verifying…" : "Verify email"}
        </button>
      )}
      {session === "different" && <SwitchAccountButton />}
      {session === "matching" && (
        <Link href="/clients" prefetch={false} className="font-medium text-accent hover:underline">Continue to your workspace →</Link>
      )}
      {(session === "signed-out" || error) && (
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
