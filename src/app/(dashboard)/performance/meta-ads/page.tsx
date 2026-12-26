import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "Meta Ads Metrics",
  description: "Compare campaign results, spend and cost per result across reporting periods.",
  robots: { index: false, follow: false },
};
import { resolvePerformanceClient } from "@/lib/performance-client-route";
import { auth } from "@/lib/auth";
import { readAgencyOverview, portfolioSummary } from "@/lib/read-agency-overview";
import { redirect } from "next/navigation";
import { AgencyOverview } from "@/components/agency-overview";
export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string,string|undefined>>;
}) {
  const params = await searchParams;
  if (params.client || params.contextClient) {
    const client = await resolvePerformanceClient("/performance/meta-ads", params);
    return <AgencyOverview key={client} initialClientId={client} />;
  }

  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  // On a transient read error the existing browser loader still offers retry.
  const overview = await readAgencyOverview(session.user.id).catch(() => null);
  return (
    <AgencyOverview
      key={overview?.asOf ?? "all"}
      initialPortfolio={overview && { asOf: overview.asOf, clients: overview.clients.map(portfolioSummary) }}
    />
  );
}
