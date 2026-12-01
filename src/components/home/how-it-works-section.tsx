"use client";

import Link from "next/link";
import { useSiteCopy } from "@/hooks/use-site-copy";

export function HowItWorksSection() {
  const { home } = useSiteCopy();

  return (
    <section className="nre-steps-section bg-navy px-6 py-20">
      <div className="mx-auto max-w-5xl">
        <div className="nre-steps-header">
          <div>
            <h2 className="text-2xl font-semibold text-white">{home.howItWorksTitle}</h2>
            <p className="mt-2 text-sm text-ink-muted">{home.howItWorksSubtitle}</p>
          </div>
          <Link href="/how-it-works" className="text-sm font-semibold text-accent-orange hover:underline">
            {home.howItWorksLink}
          </Link>
        </div>
        <ol className="nre-steps-grid">
          {home.howItWorksSteps.map((step, index) => (
            <li key={step.title} className="nre-step-card">
              <span className="nre-step-number" aria-hidden="true">{index + 1}</span>
              <div className="nre-step-copy">
                <h3 className="font-semibold text-white">{step.title}</h3>
                <p className="text-sm text-ink-muted">{step.description}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
