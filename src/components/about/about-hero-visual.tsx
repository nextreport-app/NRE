"use client";

import { ReportPreviewFrame } from "@/components/marketing/report-preview-frame";

/** The same report preview language used throughout the marketing site. */
export function AboutHeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none">
      <div
        className="nre-about-hero-glow pointer-events-none absolute -inset-6 rounded-[2rem] opacity-80"
        aria-hidden
      />
      <ReportPreviewFrame label="Agency workflow">
        <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wide text-ink-muted">
          <span>Agency workflow</span>
          <span className="text-ink-secondary">Meta · CSV → deck</span>
        </div>
        <p className="mt-4 text-lg font-semibold text-white">Weekly client deck</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {[
            { label: "Ad spend", value: "$12.4k" },
            { label: "Leads", value: "186" },
            { label: "CPL", value: "$66.7" },
            { label: "Reach", value: "842k" },
          ].map((m) => (
            <div key={m.label} className="nre-preview-metric">
              <p className="nre-preview-metric-label">{m.label}</p>
              <p className="nre-preview-metric-value">{m.value}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {["PowerPoint", "Live link", "Google Slides"].map((chip) => (
            <span
              key={chip}
              className="rounded-full border border-navy-border bg-navy-panel px-2.5 py-1 text-xs font-medium text-ink-secondary"
            >
              {chip}
            </span>
          ))}
        </div>
      </ReportPreviewFrame>
    </div>
  );
}
