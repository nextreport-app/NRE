import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PerformanceScrollReset } from "@/components/performance-scroll-reset";
import { PerformanceWarmup } from "@/components/performance-warmup";
export default async function PerformanceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const clients = await prisma.client.findMany({
    where: { userId: session.user.id },
    select: { id: true, accountName: true, metaAdAccountId: true, ga4PropertyId: true, gscSiteUrl: true },
  });
  return (
    <>
      <PerformanceScrollReset />
      <PerformanceWarmup clients={clients} />
      {children}
    </>
  );
}
