import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "Website Traffic (GA4)",
  description: "Compare sessions, engagement and key events across periods in Google Analytics 4.",
  robots: { index: false, follow: false },
};
import { resolvePerformanceClient } from "@/lib/performance-client-route";
import { WebsiteDashboard } from "@/components/website-dashboard";
export default async function WebsitePage({
  searchParams,
}: {
  searchParams: Promise<Record<string,string|undefined>>;
}) {
  const params = await searchParams;
  const client=await resolvePerformanceClient("/performance/google-analytics",params);
  return <WebsiteDashboard initialClientId={client} />;
}
