import { AccountAppearance } from "@/components/account-appearance";
import { AccountReportTemplate } from "@/components/account-report-template";
import { TemplateConversionWorkspace } from "@/components/template-conversion-workspace";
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
import {
  isGoogleAdsApiConfigured,
  isMetaApiConfigured,
  isTikTokApiConfigured,
} from "@/lib/integrations-config";
import { TikTokAdsSettings } from "@/components/tiktok-ads-settings";

function SectionHeading({
  children,
  nested = false,
}: {
  children: React.ReactNode;
  nested?: boolean;
}) {
  if (nested)
    return (
      <h3 className="mb-3 text-base font-semibold text-dash-ink">{children}</h3>
    );
  return (
    <h2 className="mb-4 border-b border-dash-border pb-3 text-[16px] font-semibold text-dash-ink">
      {children}
    </h2>
  );
}

export default async function AccountSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    templateRequest?: string;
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
        defaultReportTemplate: true,
        showAgencyNameOnCover: true,
        googleConnectedEmail: true,
        googleRefreshToken: true,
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
        trialEndsAt: true,
        paidThrough: true,
        emailVerified: true,
        reportRetentionDays: true,
      },
    }),
    searchParams,
  ]);
  if (!user) notFound();

  const {
    google_drive_connected,
    google_drive_error,
    meta_ads_connected,
    meta_ads_error,
    google_ads_connected,
    google_ads_error,
    tiktok_ads_connected,
    tiktok_ads_error,
  } = params;
  const metaConfigured = isMetaApiConfigured();
  const googleAdsConfigured = isGoogleAdsApiConfigured();
  const tiktokRegionRestricted = isIndiaCountryCode(
    await getVisitorCountryCode(),
  );
  const tiktokConfigured = isTikTokApiConfigured();

  const status = getSubscriptionStatus(user);
  const retentionOptions = allowedReportRetentionOptions(status.planId);
  const retentionDays = normalizeReportRetentionDays(
    user.reportRetentionDays,
    status.planId,
  );

  return (
    <div className="nre-account-page mx-auto max-w-3xl">
      <header className="mb-6 space-y-2">
        <h1 className="text-2xl font-bold text-dash-ink">Account settings</h1>
        <p className="text-sm leading-relaxed text-dash-ink-secondary">
          Manage your login, shared connections and report defaults. Set each
          client’s data sources and destinations in Client settings.
        </p>
      </header>
      <nav
        aria-label="Account sections"
        className="mb-6 flex flex-wrap gap-2 text-[12px] text-dash-ink-secondary"
      >
        {[
          ["account-access", "Your account"],
          ["appearance", "Appearance"],
          ["client-connections", "Client connections"],
          ["meta-ads", "Facebook profiles"],
          ["google-drive", "Shared Drive"],
          ["branding", "Branding"],
          ["report-designs", "Report templates"],
          ["retention", "Storage"],
          ["other-platform-connections", "Other platforms"],
          ["automations", "Automations"],
        ].map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            className="rounded-full border border-dash-border px-3 py-1.5 hover:text-dash-ink"
          >
            {label}
          </a>
        ))}
      </nav>
      <section
        id="account-access"
        className="mb-7 flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <h2 className="text-lg font-semibold text-dash-ink">Your account</h2>
          <p className="mt-1 break-all text-[13px] text-dash-ink-secondary">
            {user.email}
          </p>
          <p
            className={`mt-1 text-xs ${user.emailVerified ? "text-dash-success" : "text-dash-accent"}`}
          >
            {user.emailVerified
              ? "✓ Email verified"
              : "Email verification needed"}
          </p>
        </div>
        <Link
          href={`/forgot-password?email=${encodeURIComponent(user.email)}`}
          className="inline-flex min-h-11 items-center rounded-lg border border-dash-border px-3 py-2 text-sm font-medium text-dash-ink hover:border-dash-accent"
        >
          Password &amp; account access →
        </Link>
      </section>
      {(params.ga4_connected ||
        params.ga4_error ||
        params.gsc_connected ||
        params.gsc_error) && (
        <p role="status" className="mb-4 text-sm text-dash-ink-secondary">
          Manage analytics and Search Console connections in the relevant
          client’s settings.{" "}
          <Link href="/clients" className="text-dash-accent underline">
            Open My Clients
          </Link>
        </p>
      )}
      <section id="appearance" className="scroll-mt-6"><SectionHeading>Appearance</SectionHeading><AccountAppearance/></section>
      <section id="client-connections" className="mb-10 scroll-mt-6">
        <SectionHeading>Connections for individual clients</SectionHeading>
        <p className="text-sm text-dash-ink-secondary">
          Manage Meta accounts, GA4 properties, Search Console sites and Drive
          folders in each client’s settings.
        </p>
        <Link
          href="/clients"
          className="nre-account-primary mt-4 inline-flex min-h-11 items-center rounded-lg bg-dash-accent px-4 py-2 text-sm font-semibold text-white"
        >
          Open My Clients →
        </Link>
      </section>
      <section id="meta-ads" className="mb-10 scroll-mt-6">
        <SectionHeading>Facebook profiles</SectionHeading>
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
        <SectionHeading>Shared Google Drive</SectionHeading>
        <p className="mb-4 text-sm text-dash-ink-secondary">
          Connect once to use this Drive across clients. Only choose a separate
          Drive in Client settings when that client needs a different account.
        </p>
        <GoogleDriveSettings
          initialConnectedEmail={user.googleRefreshToken ? user.googleConnectedEmail : null}
          justConnected={google_drive_connected === "1"}
          connectError={google_drive_error ?? null}
        />
      </section>

      <section id="branding" className="mb-10 scroll-mt-6">
        <SectionHeading>Agency &amp; white-label branding</SectionHeading>
        <AccountSettingsForm
          initialAgencyName={user.agencyName}
          initialReportBrandingMode={normalizeReportBrandingMode(
            user.reportBrandingMode,
          )}
          hasAgencyLogo={!!user.agencyLogoUrl}
        />
      </section>

      <section id="report-designs" className="mb-10 scroll-mt-6">
        <SectionHeading>Report templates</SectionHeading>
        <p className="mb-4 text-sm text-dash-ink-secondary">Manage designs here. Choose the template for each report in Review &amp; generate.</p>
        <div>
          <h3 className="mb-3 font-semibold">Default design</h3>
          <AccountReportTemplate initialTemplate={user.defaultReportTemplate} />
        </div>
        {user.emailVerified && isAdminEmail(user.email) && (
          <Link
            href="/admin/templates"
            className="mb-4 inline-flex text-sm font-semibold text-dash-accent"
          >
            Staff template review queue →
          </Link>
        )}
        <hr className="my-6 border-0 border-t border-dash-border" />
        <div>
        <TemplateConversionWorkspace
          key={params.templateRequest ?? "all"}
          focusRequestId={
            typeof params.templateRequest === "string" &&
            params.templateRequest.length <= 120
              ? params.templateRequest
              : undefined
          }
        />
        </div>
      </section>

      <section id="retention" className="mb-10 scroll-mt-6">
        <SectionHeading>Report retention</SectionHeading>
        <ReportRetentionSettings
          initialRetentionDays={retentionDays}
          options={retentionOptions}
          planLabel={getPlanDisplayName(status.planId)}
        />
      </section>

      <section id="other-platform-connections" className="mb-10 scroll-mt-6">
        <SectionHeading>Other platform connections</SectionHeading>
        <p className="mt-2 text-[13px] text-dash-ink-secondary">
          For testing only. These platforms are not included in the current Meta
          Ads reporting launch.
        </p>
        <div className="mt-6 space-y-6">
          <section className="space-y-3">
            <SectionHeading nested>Google Ads</SectionHeading>
            <GoogleAdsSettings
              initialConnectedEmail={user.googleAdsConnectedEmail}
              initialConnected={user.googleAdsEnabled}
              justConnected={google_ads_connected === "1"}
              connectError={google_ads_error ?? null}
              googleAdsConfigured={googleAdsConfigured}
            />
          </section>

          {!tiktokRegionRestricted && <section className="space-y-3 border-t border-dash-border pt-6">
            <SectionHeading nested>TikTok Ads</SectionHeading>
            <TikTokAdsSettings
              initialConnectedName={user.tiktokConnectedName}
              initialConnected={user.tiktokAdsEnabled}
              justConnected={tiktok_ads_connected === "1"}
              connectError={tiktok_ads_error ?? null}
              regionRestricted={tiktokRegionRestricted}
              tiktokConfigured={tiktokConfigured}
            />
          </section>}
        </div>
      </section>

      <section id="automations" className="mb-10 scroll-mt-6">
        <SectionHeading>Report notifications &amp; automations</SectionHeading>
        <div className="mt-4">
          <IntegrationSettings
            initialSlackWebhookUrl={user.slackWebhookUrl}
            initialAutomationWebhookUrl={user.automationWebhookUrl}
          />
        </div>
      </section>
    </div>
  );
}
