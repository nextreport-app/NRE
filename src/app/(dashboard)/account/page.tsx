import { GscConnectionSettings } from "@/components/gsc-connection-settings";
import { isGscConfigured } from "@/lib/search-console/api";
import { AgencyTemplateLibrary } from "@/components/agency-template-library";
import { getVisitorCountryCode, isIndiaCountryCode } from "@/lib/visitor-geo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AccountSettingsForm } from "@/components/account-settings-form";
import { ReportRetentionSettings } from "@/components/report-retention-settings";
import {
  allowedReportRetentionOptions,
  normalizeReportRetentionDays,
} from "@/lib/report-retention";
import { getPlanDisplayName } from "@/lib/plan-labels";
import { normalizeReportBrandingMode } from "@/lib/report-branding";
import { GoogleDriveSettings } from "@/components/google-drive-settings";
import { MetaAdsSettings } from "@/components/meta-ads-settings";
import { GoogleAdsSettings } from "@/components/google-ads-settings";
import { IntegrationSettings } from "@/components/integration-settings";
import { getSubscriptionStatus } from "@/lib/subscription";
import { isGoogleAdsApiConfigured, isGa4ApiConfigured, isMetaApiConfigured, isTikTokApiConfigured } from "@/lib/integrations-config";
import { Ga4Settings } from "@/components/ga4-settings";
import { TikTokAdsSettings } from "@/components/tiktok-ads-settings";

const PLAN_LABELS: Record<string, string> = {
  trial: getPlanDisplayName("trial"),
  starter: getPlanDisplayName("starter"),
  professional: getPlanDisplayName("professional"),
  agency_plus: getPlanDisplayName("agency_plus"),
  cancelled: getPlanDisplayName("cancelled"),
};

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-4 border-b border-dash-border pb-3 text-[16px] font-semibold text-dash-ink">{children}</h2>
  );
}

export default async function AccountSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    google_drive_connected?: string;
    google_drive_error?: string;
    meta_ads_connected?: string;
    meta_ads_error?: string;
    google_ads_connected?: string;
    google_ads_error?: string;
    gsc_connected?: string;
    gsc_error?: string;
    ga4_connected?: string;
    ga4_error?: string;
    tiktok_ads_connected?: string;
    tiktok_ads_error?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user) notFound();

  const [user, params] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        email: true,
        agencyName: true,
        agencyLogoUrl: true,
        reportBrandingMode: true,
        showAgencyNameOnCover: true,
        googleConnectedEmail: true,
        metaConnectedName: true,
        metaConnectedUserId: true,
        googleAdsConnectedEmail: true,
        googleAdsEnabled: true,
        gscEnabled: true, gscConnectedEmail: true,
        ga4ConnectedEmail: true,
        ga4Enabled: true,
        tiktokConnectedName: true,
        tiktokAdsEnabled: true,
        slackWebhookUrl: true,
        automationWebhookUrl: true,
        planId: true,
        trialEndsAt: true, paidThrough: true, emailVerified: true,
        reportRetentionDays: true,
      },
    }),
    searchParams,
  ]);
  if (!user) notFound();

  const { google_drive_connected, google_drive_error, meta_ads_connected, meta_ads_error, google_ads_connected, google_ads_error, ga4_connected, ga4_error, tiktok_ads_connected, tiktok_ads_error } = params;
  const metaConfigured = isMetaApiConfigured();
  const googleAdsConfigured = isGoogleAdsApiConfigured();
  const ga4Configured = isGa4ApiConfigured();
  const tiktokRegionRestricted = isIndiaCountryCode(await getVisitorCountryCode());
  const tiktokConfigured = isTikTokApiConfigured();

  const status = getSubscriptionStatus(user);
  const retentionOptions = allowedReportRetentionOptions(status.planId);
  const retentionDays = normalizeReportRetentionDays(user.reportRetentionDays, status.planId);

  return (
    <div className="nre-account-page mx-auto max-w-3xl">
      <h1 className="mb-8 text-[24px] font-bold text-dash-ink">Account settings</h1>

      <p className="-mt-5 mb-5 text-[14px] leading-relaxed text-dash-ink-secondary">Manage your branding, storage and default connections. Each client has separate account links and report settings.</p>
      <nav aria-label="Account sections" className="mb-6 flex flex-wrap gap-2 text-[12px] text-dash-ink-secondary">{[["branding","Branding"],["report-designs","Report designs"],["retention","Storage"],["google-drive","Connections"],["automations","Automations"],["account-billing","Billing"]].map(([id,label]) => <a key={id} href={`#${id}`} className="rounded-full border border-dash-border px-3 py-1.5 hover:text-dash-ink">{label}</a>)}</nav>
      <section className="mb-7 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dash-border bg-dash-card p-5"><div><h2 className="text-[14px] font-semibold text-dash-ink">Your account</h2><p className="mt-1 break-all text-[13px] text-dash-ink-secondary">{user.email}</p><p className={`mt-1 text-xs ${user.emailVerified ? "text-emerald-400" : "text-dash-accent"}`}>{user.emailVerified ? "✓ Email verified" : "Email verification needed"}</p></div><Link href={`/forgot-password?email=${encodeURIComponent(user.email)}`} className="text-[13px] font-medium text-dash-accent hover:underline">Password &amp; account access →</Link></section>
      <section id="branding" className="mb-10 scroll-mt-6">
        <SectionHeading>Agency &amp; white-label branding</SectionHeading>
        <AccountSettingsForm
          initialAgencyName={user.agencyName}
          initialReportBrandingMode={normalizeReportBrandingMode(user.reportBrandingMode)}
          hasAgencyLogo={!!user.agencyLogoUrl}
        />
      </section>

      <section id="report-designs" className="mb-10 scroll-mt-6"><SectionHeading>Agency report designs</SectionHeading><AgencyTemplateLibrary/></section>

      <section id="retention" className="mb-10 scroll-mt-6">
        <SectionHeading>Report retention</SectionHeading>
        <ReportRetentionSettings
          initialRetentionDays={retentionDays}
          options={retentionOptions}
          planLabel={getPlanDisplayName(status.planId)}
        />
      </section>

      <p className="mb-5 text-sm text-dash-ink-secondary">Connections below are reusable default profiles. For a client that uses another login, open <Link href="/clients" className="text-dash-accent underline">My Clients</Link> → Client settings → Connections for this client to choose a login and link a property or site. Client-specific logins stay separate when you change a default profile.</p>
      <section id="google-drive" className="mb-10 scroll-mt-6">
        <SectionHeading>Google Drive</SectionHeading>
        <GoogleDriveSettings
          initialConnectedEmail={user.googleConnectedEmail}
          justConnected={google_drive_connected === "1"}
          connectError={google_drive_error ?? null}
        />
      </section>

      <section id="meta-ads" className="mb-10 scroll-mt-6">
        <SectionHeading>Meta Ads API Sync</SectionHeading>
        <MetaAdsSettings
          initialConnectedName={user.metaConnectedName}
          initialConnectedUserId={user.metaConnectedUserId}
          justConnected={meta_ads_connected === "1"}
          connectError={meta_ads_error ?? null}
          metaConfigured={metaConfigured}
        />
      </section>

          <section id="google-analytics" className="mb-10 scroll-mt-6">
            <SectionHeading>Google Analytics (GA4)</SectionHeading>
            <Ga4Settings
              initialConnectedEmail={user.ga4ConnectedEmail}
              initialConnected={user.ga4Enabled}
              justConnected={ga4_connected === "1"}
              connectError={ga4_error ?? null}
              ga4Configured={ga4Configured}
            />
          </section>

      <section id="search-console" className="mb-10 scroll-mt-6"><SectionHeading>Google Search Console</SectionHeading><GscConnectionSettings connected={user.gscEnabled} email={user.gscConnectedEmail} configured={isGscConfigured()} justConnected={params.gsc_connected === "1"} error={params.gsc_error}/></section>
      <details open={!!(google_ads_connected || google_ads_error || tiktok_ads_connected || tiktok_ads_error)} className="mb-10 rounded-lg border border-dash-border bg-dash-card/30 p-4">
        <summary className="cursor-pointer text-sm font-semibold text-dash-ink">Other platform connections</summary>
        <p className="mt-2 text-[13px] text-dash-ink-secondary">For testing only. These platforms are not included in the current Meta Ads reporting launch.</p>
        <div className="mt-6">
          <section className="mb-10 scroll-mt-6">
            <SectionHeading>Google Ads API Sync</SectionHeading>
            <GoogleAdsSettings
              initialConnectedEmail={user.googleAdsConnectedEmail}
              initialConnected={user.googleAdsEnabled}
              justConnected={google_ads_connected === "1"}
              connectError={google_ads_error ?? null}
              googleAdsConfigured={googleAdsConfigured}
            />
          </section>



          <section className="mb-10 scroll-mt-6">
            <SectionHeading>TikTok Ads</SectionHeading>
            <TikTokAdsSettings
              initialConnectedName={user.tiktokConnectedName}
              initialConnected={user.tiktokAdsEnabled}
              justConnected={tiktok_ads_connected === "1"}
              connectError={tiktok_ads_error ?? null}
              regionRestricted={tiktokRegionRestricted}
              tiktokConfigured={tiktokConfigured}
            />
          </section>

        </div>
      </details>

      <section id="automations" className="mb-10 scroll-mt-6">
        <SectionHeading>Report notifications &amp; automations</SectionHeading>
        <IntegrationSettings
          initialSlackWebhookUrl={user.slackWebhookUrl}
          initialAutomationWebhookUrl={user.automationWebhookUrl}
        />
      </section>

      <section id="account-billing" className="scroll-mt-6">
        <SectionHeading>Billing</SectionHeading>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-dash-border bg-dash-card p-5">
          <div>
            <p className="text-[13px] uppercase tracking-wide text-dash-ink-secondary">Current plan</p>
            <p className="mt-1 text-[18px] font-semibold text-dash-ink">
              {PLAN_LABELS[status.planId]}
              {status.isAdminOverride && <span className="ml-1 text-[13px] font-normal text-dash-accent">(Admin access)</span>}
            </p>
          </div>
          <Link
            href="/billing"
            className="nre-account-primary inline-flex min-h-11 items-center justify-center rounded-lg bg-dash-accent px-4 py-2 text-sm font-semibold text-white hover:bg-dash-accent-hover"
          >
            Manage billing →
          </Link>
        </div>
      </section>
    </div>
  );
}
