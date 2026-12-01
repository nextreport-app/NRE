"use client";

import { SpecialistTimeSavingsSection } from "@/components/home/specialist-time-savings-section";
import { useSiteCopy } from "@/hooks/use-site-copy";

export function SampleReportSection() {
  const { home } = useSiteCopy();

  return (
    <section className="nre-studio-sample-section bg-navy-panel px-6 pt-8 pb-4 sm:pt-10">
      <div className="mx-auto flex max-w-5xl flex-col gap-5 rounded-xl border-l-4 border-accent-orange bg-navy p-5 sm:p-6 md:flex-row md:items-center md:gap-8">
        <span className="nre-sample-art" aria-hidden="true">
          <svg viewBox="0 0 64 80" fill="none">
            <path d="M10 2h30l14 14v60H10Z" fill="white" stroke="#adcdf2" strokeWidth="2" />
            <path d="M40 2v14h14" stroke="#adcdf2" strokeWidth="2" />
            <rect x="19" y="28" width="26" height="5" rx="2.5" fill="#1769d2" />
            <rect x="19" y="41" width="10" height="13" rx="2" fill="#dbeafe" />
            <rect x="34" y="41" width="11" height="13" rx="2" fill="#dbeafe" />
            <path d="M19 63h26M19 68h18" stroke="#adcdf2" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold text-white sm:text-2xl">{home.sampleTitle}</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{home.sampleBody}</p>
          <SpecialistTimeSavingsSection />
        </div>
        <div className="flex flex-col gap-2 md:w-64 md:shrink-0">
          <a
            href="/sample-report.pptx"
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-accent-orange px-5 py-3 text-center text-sm font-semibold text-navy hover:bg-accent-orange-hover"
          >
            {home.sampleCta}
          </a>
        </div>
      </div>
    </section>
  );
}
