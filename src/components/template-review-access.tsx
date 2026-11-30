"use client";
import Link from "next/link";
import { signOut } from "next-auth/react";
export function TemplateReviewAccess({
  email,
  returnTo = "/admin/templates",
  needsVerification = false,
}: {
  email: string;
  returnTo?: string;
  needsVerification?: boolean;
}) {
  return (
    <section className="mx-auto max-w-xl rounded-2xl border border-dash-border bg-dash-card p-6 text-dash-ink">
      <h1 className="text-xl font-semibold">
        {needsVerification
          ? "Verify your admin email"
          : "Staff access required"}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-dash-ink-secondary">
        You’re signed in as <strong className="break-all">{email}</strong>.{" "}
        {needsVerification
          ? "Verify this email before opening private admin requests. Continue with Google can verify ownership of the same email."
          : "Template review is available to approved staff accounts."}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-dash-ink-secondary">
        Receiving a notification email doesn’t grant access to the review queue.
        Switch to your staff account, or ask your administrator to enable
        access.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() =>
            void signOut({
              callbackUrl: `/admin/login?callbackUrl=${encodeURIComponent(returnTo)}`,
            })
          }
          className="nre-account-primary inline-flex min-h-11 items-center justify-center rounded-lg bg-dash-accent px-4 py-2 text-sm font-semibold text-white"
        >
          Switch account
        </button>
        <Link
          href="/account"
          className="inline-flex min-h-11 items-center rounded-lg border border-dash-border px-4 py-2 text-sm font-semibold"
        >
          Back to Account settings
        </Link>
      </div>
    </section>
  );
}
