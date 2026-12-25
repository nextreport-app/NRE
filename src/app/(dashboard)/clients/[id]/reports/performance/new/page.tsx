import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import { PerformanceReportBuilder } from "@/components/performance-report-builder";
export const metadata = {
  title: "Website performance report",
  description: "Review the reporting period and choose sections for your GA4 or Search Console report.",
};

export default async function NewPerformanceReport({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { id } = await params;
  if (
    !(await prisma.client.findFirst({
      where: { id, userId: session.user.id },
      select: { id: true },
    }))
  )
    notFound();
  return <PerformanceReportBuilder key={id} clientId={id} />;
}
