import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { performanceClientSlugs } from "@/lib/performance-client-slug";
import { RevenueDashboard } from "@/components/revenue-dashboard";

export const metadata: Metadata = {
  title: "Leads & revenue",
  description: "Follow leads through your sales pipeline and compare outcomes by campaign.",
  robots: { index: false, follow: false },
};

export default async function RevenuePage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const clients = await prisma.client.findMany({
    where: { userId: session.user.id },
    orderBy: { accountName: "asc" },
    select: { id: true, accountName: true, currency: true, timezone: true },
  });
  // The global dashboard menu preserves the readable slug. In-page tabs and
  // Compass can supply the underlying ID. Both must resolve within this owner.
  const requested = (await searchParams).client;
  const slugs = requested ? performanceClientSlugs(clients) : null;
  const selected = requested
    ? clients.find(c => c.id === requested || slugs?.get(c.id) === requested)
    : clients[0];
  if (requested && !selected) notFound();
  const initialClientId = selected?.id ?? "";
  return <RevenueDashboard key={`${session.user.id}:${initialClientId}`} clients={clients} initialClientId={initialClientId} />;
}
