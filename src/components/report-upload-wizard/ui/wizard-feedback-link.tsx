"use client";

import Link from "next/link";

/** General product feedback — separate from per-report support tickets. */
export function WizardFeedbackLink() {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[13px] text-dash-ink-secondary">
      <span>Have an idea?</span>
      <Link
        href="/feedback"
        target="_blank"
        rel="noopener noreferrer"
        className="nre-wizard-feedback-link inline-flex items-center font-medium hover:underline"
      >
        Send product feedback
      </Link>
    </p>
  );
}
