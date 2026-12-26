import type { Metadata } from "next";

import { BrandWordmark } from "@/components/brand-wordmark";
import Link from "@/components/intent-link";

export const metadata: Metadata = {
  title: "Page not found",
  description: "This page may have moved. Return to NextReport or contact support.",
};

export default function NotFound() {
  return <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-4 px-6 py-16 text-center">
    <Link href="/" className="text-ink"><BrandWordmark /></Link>
    <h1 className="text-2xl font-semibold text-ink">Page not found</h1>
    <p className="text-sm text-ink-secondary">This page may have moved. Return home or contact support.</p>
    <div className="flex flex-wrap justify-center gap-3"><Link href="/" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-navy">Go to Home</Link><Link href="/contact" className="inline-flex min-h-11 items-center rounded-lg border border-navy-border px-4 py-2 text-sm font-semibold text-ink">Contact support</Link></div>
  </main>;
}
