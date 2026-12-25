import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "Google Search Console",
  description: "Review clicks, impressions and average position in Google Search.",
  robots: { index: false, follow: false },
};
import { resolvePerformanceClient } from "@/lib/performance-client-route";
import { SearchConsoleDashboard } from "@/components/search-console-dashboard";
export default async function SearchConsolePage({
  searchParams,
}: {
  searchParams: Promise<Record<string,string|undefined>>;
}) {
  const client=await resolvePerformanceClient("/performance/search-console",await searchParams);
  return (
    <SearchConsoleDashboard
      key={client ?? "all"}
      initialClientId={client ?? ""}
    />
  );
}
