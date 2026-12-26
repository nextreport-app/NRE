import { performanceTitle } from "@/lib/performance-reports/titles";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import { PerformanceReportBuilder } from "@/components/performance-report-builder";
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ reportId?: string; source?: string }>;
}) {
  const { reportId, source } = await searchParams;
  let platform: string | undefined;
  if (reportId && typeof reportId === "string") {
    const session = await auth();
    if (session?.user?.id) {
      const { id } = await params;
      const report = await prisma.report.findFirst({
        where: {
          id: reportId,
          clientId: id,
          client: { userId: session.user.id },
          requiresApproval: false,
          status: "COMPLETE",
        },
        select: { platform: true },
      });
      platform = report?.platform;
    }
  } else if (source === "ga4") platform = "GA4";
  else if (source === "search-console") platform = "SEARCH_CONSOLE";
  return {
    title: performanceTitle(platform),
    description: reportId
      ? "Review the saved report, download the PowerPoint and manage access."
      : "Check the reporting dates and choose the sections to include.",
  };
}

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
