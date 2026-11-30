"use client";
import { useEffect } from "react";
import Link from "next/link";
export default function TemplateReviewError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[template-review]", error);
  }, [error]);
  return (
    <section className="mx-auto max-w-xl rounded-xl border border-dash-border bg-dash-card p-6">
      <h1 className="text-xl font-semibold">Template review couldn’t load</h1>
      <p className="mt-3 text-sm leading-relaxed text-dash-ink-secondary">
        Try again. If this continues, contact support
        {error.digest ? " with the error reference below." : "."}
      </p>
      {error.digest && (
        <p className="mt-2 break-all text-xs text-dash-ink-secondary">
          Error reference: {error.digest}
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={reset}
          className="nre-account-primary min-h-11 rounded-lg bg-dash-accent px-4 py-2 text-sm font-semibold text-white"
        >
          Try again
        </button>
        <Link
          href="/account#report-designs"
          className="inline-flex min-h-11 items-center rounded-lg border border-dash-border px-4 py-2 text-sm font-semibold"
        >
          Account settings
        </Link>
      </div>
    </section>
  );
}
