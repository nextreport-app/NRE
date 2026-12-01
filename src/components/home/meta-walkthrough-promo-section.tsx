"use client";

import Link from "next/link";
import { MetaWalkthroughVideo } from "@/components/meta-walkthrough-video";

/** Homepage + marketing — Loom walkthrough without the long chapter list. */
export function MetaWalkthroughPromoSection({
  kicker = "Video walkthrough",
  title = "From Meta data to a client-ready report",
  lead = "See the CSV workflow: import, review, generate and share.",
  showFullGuideLink = true,
}: {
  kicker?: string;
  title?: string;
  lead?: string;
  showFullGuideLink?: boolean;
}) {
  return (
    <section className="nre-workflow-section border-y border-navy-border bg-navy-panel/40 px-6 py-16 sm:py-20">
      <div className="nre-studio-workflow-layout mx-auto max-w-3xl">
        <div className="nre-studio-workflow-intro">
          <p className="text-center text-xs font-semibold uppercase tracking-widest text-accent-orange">{kicker}</p>
          <h2 className="mt-2 text-center text-2xl font-bold text-white sm:text-3xl">{title}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-sm leading-relaxed text-ink-secondary sm:text-base">{lead}</p>
        </div>
        <div className="nre-studio-workflow-player mt-10">
          <MetaWalkthroughVideo showChapters={false} showStepGuide id="homepage-video-walkthrough" />
        </div>
        {showFullGuideLink ? (
          <p className="mt-6 text-center text-sm">
            <Link href="/help/download#video-walkthrough" className="font-medium text-accent-orange hover:underline">
              Step-by-step checklist on the CSV export guide →
            </Link>
          </p>
        ) : null}
      </div>
    </section>
  );
}
