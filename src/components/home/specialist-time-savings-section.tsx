"use client";

import { useSiteCopy } from "@/hooks/use-site-copy";

/** ROI strip — placed above “Client reports in three moves”. */
export function SpecialistTimeSavingsSection() {
  const { home } = useSiteCopy();

  return (
    <section className="nre-studio-time-section border-b border-navy-border bg-navy-panel px-6 pt-5 pb-8 sm:pt-6 sm:pb-10">
      <div className="nre-time-savings-card">
        <span className="nre-time-savings-icon" aria-hidden="true">
          <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="16" cy="17" r="11" />
            <path d="M16 10v7l4 2M12 2h8M16 2v4M25 6l2 2" />
          </svg>
        </span>
        <p className="text-base leading-relaxed text-ink-secondary sm:text-lg">
          {home.specialistTimeSavings}
        </p>
      </div>
    </section>
  );
}
