import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RevenueDashboard } from "@/components/revenue-dashboard";

export const metadata: Metadata = { title: "Leads & revenue | NextReport", robots: { index: false, follow: false } };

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
  const requested = (await searchParams).client;
  if (requested && !clients.some(c => c.id === requested)) notFound();
  return <RevenueDashboard key={session.user.id} clients={clients} initialClientId={requested ?? clients[0]?.id ?? ""} />;
}
