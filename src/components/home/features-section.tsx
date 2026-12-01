"use client";

import { useSiteCopy } from "@/hooks/use-site-copy";
import { HomeFeatureIcon } from "@/components/icons/home-feature-icons";

export function FeaturesSection() {
  const { home } = useSiteCopy();

  return (
    <section className="nre-features-section bg-navy-panel px-6 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <h2 className="text-center text-2xl font-semibold text-white sm:text-3xl">{home.featuresTitle}</h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-sm text-ink-muted">{home.featuresSubtitle}</p>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {home.features.map((feature, index) => {
            return (
              <div key={feature.title} className="nre-feature-card rounded-xl border border-navy-border bg-navy p-6">
                <span className={`nre-feature-icon nre-feature-icon-${index % 3}`}>
                  <HomeFeatureIcon index={index} className="h-6 w-6" />
                </span>
                <h3 className="mt-5 text-lg font-semibold text-white">{feature.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-secondary">{feature.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
