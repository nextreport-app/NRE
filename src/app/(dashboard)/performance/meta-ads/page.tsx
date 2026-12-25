import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "Meta Ads Metrics",
  description: "Compare campaign results, spend and cost per result across reporting periods.",
  robots: { index: false, follow: false },
};
import { resolvePerformanceClient } from "@/lib/performance-client-route";
import { AgencyOverview } from "@/components/agency-overview";
export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string,string|undefined>>;
}) {
  const params = await searchParams;
  const client=await resolvePerformanceClient("/performance/meta-ads",params);
  return (
    <AgencyOverview
      key={client || "all"}
      initialClientId={client}
    />
  );
}
