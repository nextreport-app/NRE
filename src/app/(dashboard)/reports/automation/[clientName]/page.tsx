import Link from "next/link";
import { ReportAreaNavigation } from "@/components/report-area-navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import { automationHref } from "@/lib/report-schedules/navigation";
import { ScheduledReportsCard } from "@/components/scheduled-reports-card";
export const metadata = {
  title: "Client report schedules",
  description: "Manage this client’s schedules and review report drafts before sending.",
};

export default async function AutomationPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientName: string }>;
  searchParams: Promise<{ client?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const [{ clientName }, { client: id }] = await Promise.all([
    params,
    searchParams,
  ]);
  if (!id) notFound();
  const client = await prisma.client.findFirst({
    where: { id, userId: session.user.id },
    select: { id: true, accountName: true, reports:{where:{status:"COMPLETE",platform:"META"},take:1,select:{id:true}} },
  });
  if (!client) notFound();
  // Next may retain an encoded segment here. Accept both representations so
  // names containing spaces or punctuation cannot redirect to themselves.
  if (clientName !== client.accountName && clientName !== encodeURIComponent(client.accountName))
    redirect(automationHref(client.id, client.accountName));
  return (
    <div className="nre-reports-page nre-automation-page mx-auto max-w-4xl space-y-6">
      <ReportAreaNavigation current="automation" />
      <Link
        href="/reports?tab=automation"
        className="inline-flex min-h-11 items-center text-sm font-semibold text-dash-accent"
      >
        ← All automations
      </Link>
      <header className="nre-automation-hero nre-keep-dark-surface">
        <p className="text-xs font-semibold uppercase tracking-widest">
          Automate reports
        </p>
        <h1 className="mt-2 text-3xl font-bold">{client.accountName}</h1>
        <p className="mt-3">
          NextReport prepares each draft on schedule. Review the draft and recipients,
          then select Send to client when you’re ready.
        </p>
      </header>
      <ScheduledReportsCard
        clientId={client.id}
        clientName={client.accountName}
        hasCompletedReport={!!client.reports?.length}
      />
    </div>
  );
}
