import Link from "next/link";
import { DEFERRED_LAUNCH_NOTICE } from "@/lib/meta-launch-scope";
export function DeferredReportingNotice() {
  return <section className="mx-auto max-w-xl space-y-4 rounded-lg border border-dash-border bg-dash-card p-6">
    <h1 className="text-xl font-semibold text-dash-ink">Google Ads and TikTok Ads reporting — coming soon</h1>
    <p className="text-sm text-dash-ink-secondary">{DEFERRED_LAUNCH_NOTICE}</p>
    <Link href="/performance/meta-ads" className="inline-flex rounded border border-dash-accent bg-dash-accent px-4 py-2 text-sm font-semibold text-white">Open Meta performance</Link>
  </section>;
}
