import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { SocialPerformanceDashboard } from "@/components/social/dashboard";
export const metadata: Metadata = {
  title: "Social Performance | NextReport",
  robots: { index: false, follow: false },
};
export default async function SocialPage({
  searchParams,
}: {
  searchParams: Promise<{ social_error?: string; social_connected?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const query = await searchParams;
  return (
    <SocialPerformanceDashboard
      viewerId={session.user.id}
      connectionError={query.social_error}
      connected={query.social_connected === "1"}
    />
  );
}
