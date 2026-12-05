import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RevenueDashboard } from "@/components/revenue-dashboard";
export default async function RevenuePage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const params = await searchParams;
  const clients = await prisma.client.findMany({
    where: { userId: session.user.id },
    select: { id: true, accountName: true, currency: true, timezone: true },
    orderBy: { accountName: "asc" },
  });
  return (
    <RevenueDashboard clients={clients} initialClientId={params.client ?? ""} />
  );
}
