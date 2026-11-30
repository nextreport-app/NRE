import { TemplateConversionWorkspace } from "@/components/template-conversion-workspace";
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
import { getSubscriptionStatus, isAdminEmail } from "@/lib/subscription";
import { isGoogleAdsApiConfigured, isMetaApiConfigured, isTikTokApiConfigured } from "@/lib/integrations-config";
import { TikTokAdsSettings } from "@/components/tiktok-ads-settings";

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
        metaAdsEnabled: true,
        metaConnectedUserId: true,
        googleAdsConnectedEmail: true,
        googleAdsEnabled: true,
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

  const { google_drive_connected, google_drive_error, meta_ads_connected, meta_ads_error, google_ads_connected, google_ads_error, tiktok_ads_connected, tiktok_ads_error } = params;
  const metaConfigured = isMetaApiConfigured();
  const googleAdsConfigured = isGoogleAdsApiConfigured();
  const tiktokRegionRestricted = isIndiaCountryCode(await getVisitorCountryCode());
  const tiktokConfigured = isTikTokApiConfigured();

  const status = getSubscriptionStatus(user);
  const retentionOptions = allowedReportRetentionOptions(status.planId);
  const retentionDays = normalizeReportRetentionDays(user.reportRetentionDays, status.planId);

  return (
    <div className="nre-account-page mx-auto max-w-3xl">
      <h1 className="mb-8 text-[24px] font-bold text-dash-ink">Account settings</h1>

      <p className="-mt-5 mb-5 text-[14px] leading-relaxed text-dash-ink-secondary">Manage your login and shared connections here. Choose each client’s data sources and report destinations in Client settings.</p>
      <nav aria-label="Account sections" className="mb-6 flex flex-wrap gap-2 text-[12px] text-dash-ink-secondary">{[["client-connections","Client connections"],["meta-ads","Facebook profiles"],["google-drive","Shared Drive"],["branding","Branding"],["report-designs","Report designs"],["retention","Storage"],["automations","Automations"]].map(([id,label]) => <a key={id} href={`#${id}`} className="rounded-full border border-dash-border px-3 py-1.5 hover:text-dash-ink">{label}</a>)}</nav>
      <section className="mb-7 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dash-border bg-dash-card p-5"><div><h2 className="text-[14px] font-semibold text-dash-ink">Your account</h2><p className="mt-1 break-all text-[13px] text-dash-ink-secondary">{user.email}</p><p className={`mt-1 text-xs ${user.emailVerified ? "text-emerald-400" : "text-dash-accent"}`}>{user.emailVerified ? "✓ Email verified" : "Email verification needed"}</p></div><Link href={`/forgot-password?email=${encodeURIComponent(user.email)}`} className="text-[13px] font-medium text-dash-accent hover:underline">Password &amp; account access →</Link></section>
      {(params.ga4_connected || params.ga4_error || params.gsc_connected || params.gsc_error) && <p role="status" className="mb-4 text-sm text-dash-ink-secondary">Manage analytics and Search Console connections in the relevant client’s settings. <Link href="/clients" className="text-dash-accent underline">Open My Clients</Link></p>}
      <section id="client-connections" className="mb-10 scroll-mt-6">
        <SectionHeading>Connections for individual clients</SectionHeading>
        <p className="text-sm text-dash-ink-secondary">Manage Meta accounts, GA4 properties, Search Console sites and Drive folders in each client’s settings.</p>
        <Link href="/clients" className="nre-account-primary mt-4 inline-flex min-h-11 items-center rounded-lg bg-dash-accent px-4 py-2 text-sm font-semibold text-white">Open My Clients →</Link>
      </section>
      <section id="meta-ads" className="mb-10 scroll-mt-6">
        <SectionHeading>Facebook profiles</SectionHeading><p className="mb-4 text-sm text-dash-ink-secondary">Save Facebook profiles here. On Import, choose a profile, then its ad account.</p>
        <MetaAdsSettings
          initialConnected={user.metaAdsEnabled}
          initialConnectedName={user.metaConnectedName}
          initialConnectedUserId={user.metaConnectedUserId}
          justConnected={meta_ads_connected === "1"}
          connectError={meta_ads_error ?? null}
          metaConfigured={metaConfigured}
        />
      </section>

      <section id="google-drive" className="mb-10 scroll-mt-6">
        <SectionHeading>Shared Google Drive</SectionHeading><p className="mb-4 text-sm text-dash-ink-secondary">One Drive login, separate folders per client. Override the login in Client settings if needed.</p>
        <GoogleDriveSettings
          initialConnectedEmail={user.googleConnectedEmail}
          justConnected={google_drive_connected === "1"}
          connectError={google_drive_error ?? null}
        />
      </section>



      <section id="branding" className="mb-10 scroll-mt-6">
        <SectionHeading>Agency &amp; white-label branding</SectionHeading>
        <AccountSettingsForm
          initialAgencyName={user.agencyName}
          initialReportBrandingMode={normalizeReportBrandingMode(user.reportBrandingMode)}
          hasAgencyLogo={!!user.agencyLogoUrl}
        />
      </section>

      <section id="report-designs" className="mb-10 scroll-mt-6"><SectionHeading>Custom report templates</SectionHeading>{isAdminEmail(user.email) && <Link href="/admin/templates" className="mb-4 inline-flex text-sm font-semibold text-dash-accent">Staff template review queue →</Link>}<TemplateConversionWorkspace/><details className="mt-6 rounded-lg border border-dash-border p-4"><summary className="cursor-pointer text-sm font-semibold">Advanced: customize a NextReport base yourself</summary><div className="mt-4"><AgencyTemplateLibrary/></div></details></section>

      <section id="retention" className="mb-10 scroll-mt-6">
        <SectionHeading>Report retention</SectionHeading>
        <ReportRetentionSettings
          initialRetentionDays={retentionDays}
          options={retentionOptions}
          planLabel={getPlanDisplayName(status.planId)}
        />
      </section>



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

      <details id="automations" className="mb-10 scroll-mt-6 rounded-xl border border-dash-border bg-dash-card p-5">
        <summary className="cursor-pointer text-sm font-semibold text-dash-ink">Report notifications &amp; automations</summary>
        <div className="mt-4">
        <IntegrationSettings
          initialSlackWebhookUrl={user.slackWebhookUrl}
          initialAutomationWebhookUrl={user.automationWebhookUrl}
        />
        </div>
      </details>
    </div>
  );
}
