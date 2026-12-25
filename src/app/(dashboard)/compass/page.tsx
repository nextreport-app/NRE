import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import { CompassWorkspace } from "@/components/compass-workspace";
export const metadata: Metadata = {
  title: "Compass",
  description: "Compare saved performance data, investigate changes and decide what to check next.",
  robots: { index: false, follow: false },
};
export default async function CompassPage({ searchParams }: { searchParams: Promise<{client?:string}> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const clients = await prisma.client.findMany({ where: { userId: session.user.id }, select: { id: true, accountName: true }, orderBy: { accountName: "asc" } });
  const requested = (await searchParams).client;
  if (requested && !clients.some(c => c.id === requested)) notFound();
  return <CompassWorkspace key={session.user.id} clients={clients} initialClientId={clients.find(c => c.id === requested)?.id ?? clients[0]?.id ?? ""} />;
}
