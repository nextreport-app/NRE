import { redirect, notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { readWebsiteOverview } from "@/lib/website-dashboard/overview";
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
  const [session, params] = await Promise.all([auth(), searchParams]);
  if (!session?.user?.id) redirect("/login");
  const client = await resolvePerformanceClient("/performance/google-analytics", params);
  const overview = await readWebsiteOverview(session.user.id, client || null, { initialPage: true });
  if (!overview) notFound();
  return <WebsiteDashboard initialView={overview} />;
}
