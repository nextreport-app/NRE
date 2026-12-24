"use client";
import { safeAuthRedirect } from "@/lib/safe-auth-redirect";

import { useState } from "react";
import { signIn, signOut } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { messageForAuthSignInError } from "@/lib/auth-sign-in-errors";
import { GoogleAuthNotice } from "@/components/auth/google-auth-notice";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { isGoogleSignInEnabled } from "@/lib/google-sign-in-enabled";
import {
  AuthFieldLabel,
  AuthPageShell,
  authInputClassName,
} from "@/components/auth/auth-page-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { normalizeAuthEmail } from "@/lib/normalize-auth-email";

export function LoginForm({
  admin = false,
  currentEmail,
  needsVerification = false,
}: {
  admin?: boolean;
  currentEmail?: string | null;
  needsVerification?: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const requestedCallback = safeAuthRedirect(params.get("callbackUrl"));
  const callbackUrl = admin
    ? requestedCallback === "/admin" || requestedCallback.startsWith("/admin/")
      ? requestedCallback
      : "/admin"
    : requestedCallback;
  const authErrorCode = params.get("error");
  const authErrorCodeDetail = params.get("code");
  const passwordResetOk = params.get("reset") === "1";
  const prefilledEmail = params.get("email")?.trim() ?? "";

  const [email, setEmail] = useState(prefilledEmail);
  const [password, setPassword] = useState("");
  const urlError =
    messageForAuthSignInError(authErrorCodeDetail) ??
    messageForAuthSignInError(authErrorCode);
  const [formError, setFormError] = useState<string | null>(null);
  const error = formError ?? urlError;
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setLoading(true);
    try {
      const normalizedEmail = normalizeAuthEmail(email);
      const res = await signIn("credentials", {
        email: normalizedEmail,
        password,
        redirect: false,
      });
      setLoading(false);
      if (res?.error) {
        const hintRes = await fetch("/api/auth/account-login-hint", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: normalizedEmail }),
        });
        const hintJson = (await hintRes.json().catch(() => ({}))) as {
          hint?: string;
        };

        if (hintJson.hint === "oauth_only") {
          setFormError(
            "This account was created with Google and has no password yet. Use Forgot password to set one — same account and data, no Google approval needed.",
          );
          return;
        }

        setFormError(
          isGoogleSignInEnabled()
            ? "Invalid email or password. If you signed up with Google, use Continue with Google — or reset your password below."
            : "Invalid email or password. Use forgot password below, or contact support if you need help.",
        );
        return;
      }
      router.push(callbackUrl);
    } catch {
      setFormError("Could not reach the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const forgotHref =
    email.trim().length > 0
      ? `/forgot-password?email=${encodeURIComponent(email.trim())}`
      : "/forgot-password";

  return (
    <AuthPageShell
      title={admin ? "Admin sign in" : "Log in"}
      subtitle={
        admin
          ? "Review template submissions and customer requests."
          : "Access your agency workspace and client reports."
      }
      footer={
        admin ? (
          <p className="text-center text-sm text-ink-muted">
            For approved staff accounts.{" "}
            <Link
              href="/login"
              className="font-medium text-accent hover:underline"
            >
              Customer login →
            </Link>
          </p>
        ) : (
          <p className="text-center text-sm text-ink-muted">
            Don&apos;t have an account?{" "}
            <Link
              href="/signup"
              className="font-medium text-accent hover:underline"
            >
              Sign up free
            </Link>
          </p>
        )
      }
    >
      {admin && currentEmail && (
        <div className="mb-4 rounded-lg border border-navy-border p-3 text-sm text-ink-secondary">
          <p>
            Signed in as <strong className="break-all">{currentEmail}</strong>.{" "}
            {needsVerification
              ? "Verify this email or continue with Google to use admin tools."
              : "Use your approved admin account to continue."}
          </p>
          <button
            type="button"
            onClick={() =>
              void signOut({
                callbackUrl: `/admin/login?callbackUrl=${encodeURIComponent(callbackUrl)}`,
              })
            }
            className="mt-2 font-semibold text-accent underline"
          >
            Switch account
          </button>
        </div>
      )}
      {passwordResetOk ? (
        <p
          role="status"
          className="mb-4 rounded-md border border-dash-success/50 bg-dash-card px-3 py-2 text-sm text-dash-success"
        >
          Password updated. Log in with your new password.
        </p>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <AuthFieldLabel htmlFor="email">Email</AuthFieldLabel>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={authInputClassName}
            placeholder="you@agency.com"
          />
        </div>
        <div>
          <AuthFieldLabel
            htmlFor="password"
            action={
              <Link
                href={forgotHref}
                className="text-xs font-medium text-accent hover:underline"
              >
                Forgot password?
              </Link>
            }
          >
            Password
          </AuthFieldLabel>
          <PasswordInput
            id="password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            placeholder="Your password"
          />
        </div>
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        <button
          type="submit"
          disabled={loading || googleLoading}
          className="w-full rounded-md bg-accent px-3 py-2.5 text-sm font-semibold text-navy hover:bg-accent-hover disabled:opacity-60"
        >
          {loading ? "Logging in…" : admin ? "Sign in as admin" : "Log in"}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
        <div className="h-px flex-1 bg-navy-border" />
        or
        <div className="h-px flex-1 bg-navy-border" />
      </div>

      <GoogleSignInButton
        callbackUrl={callbackUrl}
        disabled={loading}
        loading={googleLoading}
        onError={(message) => {
          setGoogleLoading(false);
          setFormError(message);
        }}
        onStart={() => {
          setFormError(null);
          setGoogleLoading(true);
        }}
      />

      {isGoogleSignInEnabled() ? <GoogleAuthNotice /> : null}
    </AuthPageShell>
  );
}
