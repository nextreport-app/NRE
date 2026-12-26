import { redirect } from "next/navigation";
import { reminderView } from "@/lib/report-reminders/model";
import { resolveClientUserFromConnections } from "@/lib/client-provider-connections";
import { clientConnectionState } from "@/lib/client-card-summary";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ClientList } from "@/components/client-list";
import { ClientsGettingStarted } from "@/components/clients-getting-started";
import { FirstReportGuide } from "@/components/first-report-guide";
import { ClientsPageHeader, ClientsPageSupportLine } from "@/components/clients-page-chrome";

export const metadata = {
  title: "My Clients",
  description: "Manage client workspaces, connect data sources and create reports.",
};

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const scheduling = (await searchParams).task === "schedule";
  if(scheduling) redirect("/reports?tab=automation");
  const session = await auth();
  const userId = session?.user?.id;
  const [owner, clients] = await Promise.all([
    userId ? prisma.user.findUnique({ where: { id: userId }, select: { emailVerified: true, onboardingDismissedAt: true, metaAdsEnabled: true, metaAccessToken: true, ga4Enabled: true, ga4RefreshToken: true, gscEnabled: true, gscRefreshToken: true } }) : null,
    userId ? prisma.client.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          lastReportSentAt: true,
          reportReminder: true,
          userId: true, hasProviderConnections: true,
          providerConnections: { include: { sharedMetaProfile: true } },
          accountName: true,
          currency: true,
          timezone: true,
          metaAdAccountId: true,
          metaAdAccountName: true,
          reports: { where: { status: "COMPLETE", OR: [{requiresApproval:false},{approvedAt:{not:null}}] }, orderBy: [{ completedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], take: 1, select: { id: true, emailsSent: true, completedAt: true, createdAt: true } },
          reportSchedules: { where: { enabled: true }, orderBy: { nextRunAt: "asc" }, take: 1, select: { nextRunAt: true, timezone: true } },
          reportingRoutines: { where: { enabled: true }, take: 1, select: { id: true } },
          ga4PropertyId: true,
          gscSiteUrl: true,
          ga4PropertyName: true,
          previousMonthDataUrl: true,
          previousMonthDataUpdatedAt: true,
        },
      }) : [],
  ]);

  const reminderNow = new Date().toISOString();
  const clientCards = clients.map((c) => {
    const clientOwner=resolveClientUserFromConnections(owner,c,c.providerConnections);
    return ({
    id: c.id,
    accountName: c.accountName,
    lastReportSentAt: c.lastReportSentAt?.toISOString() ?? null,
    reminder: c.reportReminder ? reminderView(c.reportReminder) : null,
    reminderNow,
    currency: c.currency,
    timezone: c.timezone,
    hasPreviousMonthData: !!c.previousMonthDataUrl,
    previousMonthDataUpdatedAt: c.previousMonthDataUpdatedAt?.toISOString() ?? null,
    metaConnection: clientConnectionState(!!c.metaAdAccountId, !!(clientOwner?.metaAdsEnabled && clientOwner.metaAccessToken)),
    ga4Connection: clientConnectionState(!!c.ga4PropertyId, !!(clientOwner?.ga4Enabled && clientOwner.ga4RefreshToken)),
    gscConnection: clientConnectionState(!!c.gscSiteUrl, !!(clientOwner?.gscEnabled && clientOwner.gscRefreshToken)),
    gscSiteName: c.gscSiteUrl,
    metaAccountName: c.metaAdAccountName,
    lastReportAt: (c.reports[0]?.completedAt ?? c.reports[0]?.createdAt)?.toISOString() ?? null,
    nextScheduleAt: c.reportSchedules[0]?.nextRunAt.toISOString() ?? null,
    nextScheduleTimezone: c.reportSchedules[0]?.timezone ?? c.timezone,
    hasGa4Property: !!c.ga4PropertyId,
    ga4PropertyName: c.ga4PropertyName,
  });});

  const isEmpty = clientCards.length === 0;
  // A completed report takes priority over newer, empty workspaces in the guide.
  const guideClient = clients.find(c => c.reports.length > 0) ?? clients[0];
  return (
    <div className="nre-clients-page mx-auto max-w-5xl">
      <ClientsPageHeader isEmpty={isEmpty} clientCount={clientCards.length} scheduling={scheduling} />
      {!!owner?.emailVerified && !owner.onboardingDismissedAt && guideClient && <FirstReportGuide client={{
        id: guideClient.id,
        name: guideClient.accountName,
        report: guideClient.reports[0] ?? null,
        sentAt: guideClient.lastReportSentAt?.toISOString() ?? null,
        repeatPlanned: !!guideClient.reportReminder?.enabled || guideClient.reportSchedules.length > 0 || guideClient.reportingRoutines.length > 0,
      }} />}

      {isEmpty ? <ClientsGettingStarted emailVerified={!!owner?.emailVerified} /> : <ClientList clients={clientCards} totalCount={clientCards.length} scheduling={scheduling} />}

      <ClientsPageSupportLine />
    </div>
  );
}
