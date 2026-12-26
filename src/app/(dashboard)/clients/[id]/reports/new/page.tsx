import {routineAvailable,routineWizardSetup} from "@/lib/reporting-desk/workflow";
import { resolveReportWizardClient } from "@/lib/report-wizard-client-route";
import Link from "next/link";
import { scheduleSettingsSchema } from "@/lib/report-schedules/calendar";
import { driveConnectionStatus } from "@/lib/drive-connection-status";
import { clientProviderIsScoped, resolveClientUser } from "@/lib/client-provider-connections";
import { isAdPlatformApiSyncEnabled } from "@/lib/ad-platform-api-sync";
import { redirect } from "next/navigation";
import { isLaunchReportTypeEnabled } from "@/lib/meta-launch-scope";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CURRENCY_SYMBOLS } from "@/lib/nre/format";
import { ReportUploadWizard } from "@/components/report-upload-wizard";
import { PaywallScreen } from "@/components/paywall-screen";
import { getSubscriptionStatus } from "@/lib/subscription";
import {
  isGoogleAdsApiConfigured,
  isMetaApiConfigured,
  isTikTokApiConfigured,
} from "@/lib/integrations-config";
import { shouldShowTikTokForCurrentVisitor } from "@/lib/visitor-geo";
import {
  loadPreviousMonthDataCampaigns,
  loadPreviousMonthDataCampaignSpend,
  parsePreviousMonthSelectedCampaigns,
} from "@/lib/nre/previous-month-data";
import { normalizeReportBrandingMode } from "@/lib/report-branding";

export async function generateMetadata({ searchParams }: {
  searchParams: Promise<{ resumeReport?: string; automate?: string; scheduleId?: string }>;
}) {
  const { resumeReport, automate, scheduleId } = await searchParams;
  if (automate === "WEEKLY" || automate === "MONTHLY") {
    return {
      title: scheduleId ? "Edit report schedule" : "Set up a report schedule",
      description: "Choose campaigns, metrics and when to prepare each draft for review.",
    };
  }
  return resumeReport
    ? { title: "Report options", description: "Open a saved report to download or share it." }
    : { title: "Create a report", description: "Import ad data, select campaigns and metrics, then review and generate your report." };
}

export default async function NewReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ resumeReport?: string; automate?: string; scheduleId?: string; reportType?: string; routine?:string; routineId?:string }>;
}) {
  const { id: token } = await params;
  const session = await auth();
  if (!session?.user) notFound();
  const query = await searchParams;
  const id = await resolveReportWizardClient(session.user.id, token, query);

  const [client, rawUser] = await Promise.all([
    prisma.client.findUnique({ where: { id },include:{reportReminder:true} }),
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        name: true,
        email: true,
        planId: true,
        trialEndsAt: true,
        paidThrough: true,
        emailVerified: true,
        googleRefreshToken: true,
        googleConnectedEmail: true,
        metaConnectedName: true,
        metaAccessToken: true,
        googleAdsRefreshToken: true,
        tiktokAdsEnabled: true,
        tiktokAccessToken: true,
        ga4Enabled: true,
        ga4RefreshToken: true,
        agencyName: true,
        reportBrandingMode: true,
        showAgencyNameOnCover: true,
      },
    }),
  ]);
  if (!client || client.userId !== session.user.id) notFound();
  const extraRoutine=query.routineId ? await prisma.reportingRoutine.findFirst({where:{id:query.routineId,clientId:id,client:{userId:session.user.id}}}) : null;
  if(query.routineId && !extraRoutine)notFound();
  const routine=extraRoutine??client.reportReminder;
  const taskSetup=query.routine === "1" && !query.resumeReport && !query.automate && routine && routineAvailable(routine.reportPlatform,routine.reportType) && routine.reportPlatform === "META" ? routineWizardSetup(routine.reportType) : null;
  const user = await resolveClientUser(rawUser, client);
  if (!user) notFound();

  // Existing decks keep their original type; never relabel a hidden type as Weekly.
  const { resumeReport, automate } = query;
  const automationCadence =
    automate === "WEEKLY" || automate === "MONTHLY" ? automate : undefined;
  let savedAutomation = automationCadence && query.scheduleId
    ? await prisma.reportSchedule.findFirst({
        where: { id: query.scheduleId, clientId: id },
        select: { id: true, settingsJson: true },
      })
    : null;
  if (query.scheduleId && !savedAutomation) notFound();
  let automationSettings = null;
  try {
    automationSettings = savedAutomation
      ? scheduleSettingsSchema.parse(JSON.parse(savedAutomation.settingsJson))
      : null;
  } catch {
    /* Review a fresh setup if an old config is invalid. */
  }

  if (automationSettings?.monthly) redirect(`/clients/${id}/schedules`);
  if (query.reportType && automationSettings && (automationSettings.reportType ?? automationSettings.cadence) !== query.reportType) {
    savedAutomation = null;
    automationSettings = null;
  }

  if (resumeReport) {
    const previousReport = await prisma.report.findFirst({
      where: { id: resumeReport, clientId: id },
      select: { reportType: true, status: true, platform: true },
    });
    // These are persisted names for completed Meta sections, not additional
    // report engines. The original selection or share determines the layout.
    const standalone = previousReport?.status === "COMPLETE" && previousReport.platform === "META" &&
      (previousReport.reportType === "CREATIVE" || previousReport.reportType === "BREAKDOWN");
    if (previousReport && !standalone && !isLaunchReportTypeEnabled(previousReport.reportType))
      redirect(`/clients/${id}/reports`);
  }

  const status = getSubscriptionStatus(user);
  const showTikTokOption = await shouldShowTikTokForCurrentVisitor();

  let previousMonthCampaigns: string[] = [];
  let previousMonthCampaignSpend: Record<string, number> = {};
  if (client.previousMonthDataUrl) {
    try {
      previousMonthCampaigns = await loadPreviousMonthDataCampaigns(
        client.previousMonthDataUrl,
        client.timezone,
      );
      previousMonthCampaignSpend = await loadPreviousMonthDataCampaignSpend(
        client.previousMonthDataUrl,
        client.timezone,
      );
    } catch {
      previousMonthCampaigns = [];
      previousMonthCampaignSpend = {};
    }
  }
  const previousMonthSelectedCampaigns = parsePreviousMonthSelectedCampaigns(
    client.previousMonthSelectedCampaigns,
  );

  if (status.isBlocked) {
    return (
      <PaywallScreen
        message="Your free trial has ended. Choose a plan to generate reports for this client."
        userEmail={user.email}
        userName={user.name}
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      {automationCadence && (
        <Link
          href={`/clients/${id}/schedules`}
          className="mb-4 inline-flex min-h-11 items-center text-sm text-dash-ink-secondary hover:text-dash-ink"
        >
          ← Back to {client.accountName}’s automation
        </Link>
      )}
      <Suspense
        fallback={
          <p className="p-6 text-[13px] text-dash-ink-secondary">Loading…</p>
        }
      >
        <ReportUploadWizard
          key={`${client.id}:${automationCadence ?? (query.routine === "1" ? `routine:${query.routineId??"main"}` : "report")}`}
          initialReportingTask={taskSetup ?? (automationCadence && query.reportType && ["WEEKLY", "MONTHLY", "DAY_BREAKDOWN", "COMPARISON"].includes(query.reportType) ? routineWizardSetup(query.reportType) : null)}
          automationCadence={automationCadence}
          automationScheduleId={savedAutomation?.id}
          automationSettings={automationSettings}
          userId={session.user.id}
          clientId={client.id}
          clientName={client.accountName}
          linkedMetaAdAccountId={client.metaAdAccountId}
          linkedMetaAdAccountName={client.metaAdAccountName}
          clientTimezone={client.timezone}
          clientCurrency={client.currency}
          currencySymbol={CURRENCY_SYMBOLS[client.currency] ?? "$"}
          hasGoogleDriveConnected={!!user.googleRefreshToken}
          initialDriveConnection={driveConnectionStatus(rawUser!, user, clientProviderIsScoped(user, "google-drive"))}
          initialLastDriveFolderId={client.lastDriveFolderId}
          initialLastDriveFolderName={client.lastDriveFolderName}
          hasPreviousMonthData={!!client.previousMonthDataUrl}
          initialPreviousMonthDataUpdatedAt={
            client.previousMonthDataUpdatedAt?.toISOString() ?? null
          }
          initialPreviousMonthCampaigns={previousMonthCampaigns}
          initialPreviousMonthSelectedCampaigns={previousMonthSelectedCampaigns}
          initialPreviousMonthCampaignSpend={previousMonthCampaignSpend}
          clientTemplate={client.template}
          metaConnected={!!user.metaAccessToken}
          metaConnectedName={user.metaConnectedName}
          metaConfigured={isMetaApiConfigured()}
          apiSyncEnabled={isAdPlatformApiSyncEnabled()}
          googleAdsConfigured={isGoogleAdsApiConfigured()}
          googleAdsConnected={!!user.googleAdsRefreshToken}
          tiktokConfigured={isTikTokApiConfigured()}
          tiktokConnected={!!user.tiktokAccessToken}
          hasGa4Property={!!client.ga4PropertyId}
          ga4Connected={!!user.ga4RefreshToken || user.ga4Enabled}
          showTikTokOption={showTikTokOption}
          clientMonthlyBudget={client.monthlyBudget}
          clientShowBudgetPacingOnCover={client.showBudgetPacingOnCover}
          initialAgencyName={user.agencyName}
          initialReportBrandingMode={normalizeReportBrandingMode(
            user.reportBrandingMode,
          )}
          initialShowAgencyNameOnCover={
            user.agencyName?.trim()
              ? (user.showAgencyNameOnCover ?? false)
              : false
          }
          accountDisplayName={user.name}
        />
      </Suspense>
    </div>
  );
}
