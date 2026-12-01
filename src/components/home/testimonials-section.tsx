"use client";

import Link from "next/link";

export function TestimonialsSection() {
  return (
    <section className="nre-studio-pilot-section border-t border-navy-border bg-navy px-6 py-20">
      <div className="nre-pilot-strip mx-auto max-w-5xl">
        <div className="nre-pilot-copy">
          <p className="nre-pilot-eyebrow text-sm font-medium uppercase tracking-widest text-accent">Agency pilot</p>
          <h2 className="text-white">Try it with a report you already know</h2>
          <p className="text-ink-secondary">Bring a Meta Ads CSV and a previous client report. Compare the numbers, review the deck, and tell us what your agency needs before making it part of your workflow.</p>
        </div>
        <Link href="/book-demo" className="nre-studio-pilot-cta inline-flex bg-accent px-5 py-3 font-semibold text-navy">Book a reporting walkthrough</Link>
      </div>
    </section>
  );
}
