import { resolvePerformanceClient } from "@/lib/performance-client-route";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { SocialPerformanceDashboard } from "@/components/social/dashboard";
export const metadata: Metadata = {
  title: "Social Stats and Content Coach",
  description: "Compare Facebook and Instagram performance and plan your next posts with Content Coach.",
  robots: { index: false, follow: false },
};
export default async function SocialPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const query = await searchParams;
  await resolvePerformanceClient("/performance/social", query);
  return (
    <SocialPerformanceDashboard
      key={query.client ?? "all"}
      viewerId={session.user.id}
      connectionError={query.social_error}
      connected={query.social_connected === "1"}
    />
  );
}
