import {
  MetaAdsBrandIcon,
  Ga4BrandIcon,
  SearchConsoleBrandIcon,
} from "./platform-brand-icons";
import { MetaPlatformIcon } from "./meta-platform-icon";
import type { ReactNode } from "react";
import { OverviewNavigation } from "./overview-navigation";
import { performanceDestinations } from "@/lib/performance-navigation";
type View = (typeof performanceDestinations)[number]["key"];
const descriptions: Record<View, string> = {
  social:
    "Compare Facebook and Instagram content, audience and engagement with the previous period.",
  meta: "Compare campaign results, costs and spending with the previous period.",
  website:
    "Compare website traffic, engagement and key events with the previous period.",
  seo: "Compare organic Google Search clicks, visibility and rankings with the previous period.",
  revenue: "Follow recorded qualified leads, customers and sales value by campaign.",
};
/** Shared heading and source navigation for performance dashboards. */
export function PerformancePageHeader({
  view,
  clientId,
  badge,
}: {
  view: View;
  clientId?: string;
  badge?: ReactNode;
}) {
  const destination = performanceDestinations.find(
    (item) => item.key === view,
  )!;
  return (
    <header>
      <h1 className="nre-performance-page-title flex flex-wrap items-center gap-2">
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center gap-1"
        >
          {view === "revenue" ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 19V5m0 14h16M8 15v-3m5 3V8m5 7V4" /></svg>
          ) : view === "meta" ? (
            <MetaAdsBrandIcon />
          ) : view === "website" ? (
            <Ga4BrandIcon />
          ) : view === "seo" ? (
            <SearchConsoleBrandIcon />
          ) : (
            <>
              <MetaPlatformIcon platform="facebook" />
              <MetaPlatformIcon platform="instagram" />
            </>
          )}
        </span>
        {destination.label}
        {badge}
      </h1>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        {descriptions[view]}
      </p>
      <OverviewNavigation current={view} clientId={clientId} />
    </header>
  );
}
