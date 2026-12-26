import { AnalyticsPreferencesButton } from "@/components/analytics-preferences-button";
import Link from "next/link";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { PublicNav } from "@/components/public-nav";
import { BetaBanner } from "@/components/beta-banner";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description: "NextReport privacy policy — how we handle your account data, CSV uploads, and optional API connections.",
  path: "/privacy",
});

export default async function PrivacyPage() {
  const session = await auth();
  const loggedIn = !!session?.user;

  return (
    <>
      <BetaBanner />
      <PublicNav loggedIn={loggedIn} />
      <main className="nre-legal-page mx-auto w-full max-w-2xl flex-1 px-6 py-16">
      <Link href="/" className="text-sm text-accent hover:underline">
        ← Back to NextReport
      </Link>

      <h1 className="mt-6 text-3xl font-semibold text-white">Privacy Policy</h1>
      <p className="mt-2 text-sm text-ink-muted">Last updated December 26, 2026</p>

      <div className="mt-8 space-y-8 text-sm leading-relaxed text-ink-secondary">
        <p>
          NextReport (&ldquo;NextReport,&rdquo; &ldquo;we,&rdquo; &ldquo;us,&rdquo; or
          &ldquo;our&rdquo;) operates the NextReport web application at{" "}
          <span className="text-white">nextreport.net</span>. This Privacy Policy
          explains what information we collect, how we use it, and the choices you
          have.
        </p>

        <p className="mt-4 text-sm leading-relaxed text-ink-secondary">We retain minimal report-generation metadata for up to 90 days to measure completed reports and failures, without storing CSV contents or client names in those receipts. Transactional email bodies are retained in our delivery queue for up to 30 days after provider acceptance; unresolved messages remain queued for investigation, and minimal delivery and deduplication records remain for reliability. Operational summaries are sent only to configured NextReport administrators. Deleting a report does not immediately erase these operational records.</p>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">1. Information we collect</h2>
          <ul className="list-inside list-disc space-y-1.5">
            <li>
              <span className="text-white">Account information</span> — your name,
              email address, and a securely hashed password, or your Google profile
              information if you sign in with Google.
            </li>
            <li>
              <span className="text-white">Client workspace data</span> — the
              client and ad account details you add to organise your reports (account
              names, currency, timezone).
            </li>
            <li>
              <span className="text-white">Uploaded report files</span> — the CSV,
              TSV, or Excel exports you upload to generate a report, and the
              PowerPoint reports we generate from them.
            </li>
            <li>
              <span className="text-white">AI insight inputs</span> —
              report metrics and text used to generate insights when you use AI features.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">2. How we use your information</h2>
          <p>We use the information above solely to operate NextReport, specifically to:</p>
          <ul className="mt-2 list-inside list-disc space-y-1.5">
            <li>authenticate you and keep your account secure;</li>
            <li>generate the PowerPoint reports you request from your uploaded data;</li>
            <li>
              call the AI providers configured for the Service to write report insights
              when you use AI features; and
            </li>
            <li>maintain and improve the reliability of the service.</li>
          </ul>
          <p className="mt-2">We do not sell your data, and we do not use your uploaded ad data to train any models.</p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">
            Facebook &amp; Instagram Social Performance
          </h2>
          <p>
            With your permission, we read managed Page and linked Instagram
            professional-account metadata, captions, public content links and
            thumbnails, available insights, current follower totals and
            aggregate audience breakdowns. Connecting business Pages additionally requests business_management to discover Pages owned by or shared through your business portfolios. NextReport uses this connection for read-only reporting and does not change your business assets. Social connections are separate
            from Meta Ads. We store encrypted access grants, private cached
            insights, observed follower/content counts and theme labels you
            assign to help you compare performance. We do not retrieve private
            messages or individual lead details, or publish or edit your Meta
            content.
          </p>
          <p className="mt-2">
            Disconnect through Social Performance → Manage social connections
            to remove the connection and its saved social data. Removing our
            separate social app in Meta also triggers local deletion.
            Snapshots and observations older than 90 days are pruned when you
            refresh; connection metadata and theme labels remain until
            disconnect or account deletion. Social insights are not published
            through report share links or sent to AI providers.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">3. Google user data</h2>
          <p>
            If you choose <span className="text-white">Sign in with Google</span> or{" "}
            <span className="text-white">Connect Google Drive</span>, we receive Google user
            data only as described below and only to provide NextReport features you request.
            Our use of information received from Google APIs adheres to the{" "}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy"
              className="text-accent hover:underline"
              rel="noopener noreferrer"
              target="_blank"
            >
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements.
          </p>
          <ul className="mt-2 list-inside list-disc space-y-1.5">
            <li>
              <span className="text-white">Sign in with Google</span> — we receive your Google
              account ID, name, email address, and profile picture. We use this solely to create
              and secure your NextReport account and to identify you when you sign in.
            </li>
            <li>
              <span className="text-white">Connect Google Drive</span> — with your consent we
              request the Google Drive <span className="text-white">drive.file</span> scope. We
              use it to save a Google Slides copy in My Drive by default. You can choose
              a folder instead. Its permissions may give others access. We enable
              viewer access for anyone with the link only when you select that option
              for the copy. We do not browse, list, or read
              other files in your Drive except the files this app creates for that upload.
            </li>
            <li>
              <span className="text-white">Connect Google Ads</span> — with your consent we
              request the Google Ads API{" "}
              <span className="text-white">https://www.googleapis.com/auth/adwords</span> scope
              (read-only reporting access), plus <span className="text-white">openid</span> and{" "}
              <span className="text-white">email</span> to identify the connected Google account.
              We use this solely to list Google Ads customer accounts you can access, fetch
              read-only campaign performance metrics you request for report generation, and
              verify that API access works. We do not create, edit, or manage ads, budgets, or
              campaigns on your behalf.
            </li>
            <li>
              <span className="text-white">Connect Google Analytics (GA4)</span> — with your
              consent we request the{" "}
              <span className="text-white">https://www.googleapis.com/auth/analytics.readonly</span>{" "}
              scope, plus <span className="text-white">openid</span> and{" "}
              <span className="text-white">email</span>. This is a separate OAuth grant from
              Google Ads and Google Drive. We use it only to list GA4 properties you can access,
              let you link one property per client workspace, and run read-only Analytics reports
              (for example sessions, channels, and conversions) for Website Traffic reports you
              generate. We do not modify your Analytics configuration.
            </li>
            <li>
              <span className="text-white">Connect Google Search Console</span> — with your consent we request <span className="text-white">https://www.googleapis.com/auth/webmasters.readonly</span>, plus openid and email. We list sites your Google login can access and read search clicks, impressions, CTR, average position, queries, pages, country and device breakdowns for the site you select per client. We do not verify or modify sites, submit sitemaps, request indexing, or change search settings. This connection is separate from Google Analytics and Drive. Refresh tokens are encrypted at rest.
              The dashboard cache is private to your account. Unlinking a site, changing or disconnecting its connection, or deleting the client or account removes the corresponding cached rows.
              Search queries are off by default in new reports. Selecting Top search queries includes those terms in the browser report and the PPTX. Older reports may already include queries. Changing the connection does not change previously generated reports.
            </li>
          </ul>
          <p className="mt-2">
            OAuth access and refresh tokens for Google Ads, Search Console and GA4 are stored in our database and
            are used only to perform the actions above on your behalf until you disconnect the integration
            or revoke access in your{" "}
            <a
              href="https://myaccount.google.com/permissions"
              className="text-accent hover:underline"
              rel="noopener noreferrer"
              target="_blank"
            >
              Google Account permissions
            </a>
            .
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">
            4. Sharing, transfer, and disclosure of data
          </h2>
          <p>
            We do not sell your personal information or Google user data. We do not share Google
            user data with third parties for their independent advertising, marketing, or
            analytics.
          </p>
          <p className="mt-2">
            We disclose or transfer data only in these circumstances:
          </p>
          <ul className="mt-2 list-inside list-disc space-y-1.5">
            <li>
              <span className="text-white">Report links</span> — anyone with a published report link can view the report and download the PPTX without signing in. Review the selected sections, including page URLs and any search queries, before sharing. Recipients can forward the link or keep downloaded copies.
            </li>
            <li>
              <span className="text-white">Service providers (processors)</span> — companies that
              host and operate NextReport on our behalf, including Hostinger (application hosting),
              Supabase (PostgreSQL database), and Vercel Blob (generated report file storage).
              They process data only under our instructions to provide the service.
            </li>
            <li>
              <span className="text-white">AI providers (optional)</span> — when you use AI features,
              relevant report metrics and text are sent to the configured providers, which may
              include Anthropic, Groq, and Google Gemini. We do not use Google sign-in data
              for that purpose.
            </li>
            <li>
              <span className="text-white">Legal and safety</span> — when required by applicable
              law, regulation, legal process, or to protect the rights, safety, and security of
              NextReport, our users, or others.
            </li>
            <li>
              <span className="text-white">Business transfer</span> — if we are involved in a
              merger, acquisition, or sale of assets, user data may transfer as part of that
              transaction, subject to this policy.
            </li>
          </ul>
          <p className="mt-2">
            Some service providers may process data in the United States or other countries. Where
            required, we rely on appropriate safeguards for international transfers.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">5. Data protection and security</h2>
          <p>
            We treat account credentials, OAuth tokens, and uploaded advertising data as
            sensitive and apply technical and organizational measures to protect them, including:
          </p>
          <ul className="mt-2 list-inside list-disc space-y-1.5">
            <li>
              <span className="text-white">Encryption in transit</span> — all communication with
              NextReport uses HTTPS (TLS).
            </li>
            <li>
              <span className="text-white">Encryption at rest</span> — data stored with our
              infrastructure providers (Supabase, Vercel Blob) is encrypted at rest by those
              platforms.
            </li>
            <li>
              <span className="text-white">Access controls</span> — passwords are stored using
              one-way hashing; Google OAuth tokens are accessible only in connection with your
              authenticated account and the features you enable.
            </li>
            <li>
              <span className="text-white">Least privilege</span> — we request the minimum Google
              OAuth scopes needed (profile/email for sign-in; drive.file for optional Drive
              uploads; adwords for read-only Google Ads reporting; analytics.readonly for read-only
              GA4 website reporting).
            </li>
            <li>
              <span className="text-white">Monitoring and updates</span> — we maintain the
              application and dependencies with security patches as part of normal operations.
            </li>
          </ul>
          <p className="mt-2">
            No method of transmission or storage is 100% secure. If you believe your account has
            been compromised, contact us immediately at{" "}
            <a href="mailto:hello@nextreport.net" className="text-accent hover:underline">
              hello@nextreport.net
            </a>
            .
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">6. Where your data is stored</h2>
          <p>
            Account and workspace data is stored in a PostgreSQL database hosted by
            Supabase. Generated report files are stored using Vercel Blob storage,
            accessible through authenticated accounts and active report-sharing links you enable. The application itself is
            hosted on Hostinger.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">7. Cookies</h2>
          <p>
            We use authentication cookies to keep you signed in and local storage to remember preferences. When optional analytics is configured, Google Analytics and Microsoft Clarity are enabled on approved public pages only after you allow analytics. Clarity provides heatmaps and session recordings to help us understand how those pages are used. Recording is stopped when you enter private account, client, wizard or report pages. You can decline or change your choice through <AnalyticsPreferencesButton />. We do not enable advertising personalization or send form contents to analytics.
          </p>
          <p className="mt-3">
            If you allow analytics, NextReport also measures loading, interaction delays and layout stability on selected pages, including pricing and performance dashboards. Your browser sends timings, a page category and a mobile or desktop group directly to NextReport. These measurements exclude page URLs, account or client identifiers, form values and report data. You can withdraw permission above. We respect Global Privacy Control and Do Not Track for these measurements.
          </p>
          <p className="mt-3">
            We separately measure how long our servers take to respond for operational reliability. We keep aggregate performance counts for 28 days, then remove expired counts during scheduled cleanup.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">8. Data retention and deletion</h2>
          <p>
            We retain account data while your account is active. Report storage defaults to 7 days.
            Your plan determines which retention periods you can select in Account settings.
            Saved delivery copies have their own retention window. Expiry does not remove copies
            already downloaded or saved to Google Drive. You may request deletion of your account and all
            associated data at any time by emailing us at{" "}
            <a href="mailto:hello@nextreport.net" className="text-accent hover:underline">
              hello@nextreport.net
            </a>
            , or by following the instructions on our{" "}
            <Link href="/data-deletion" className="text-accent hover:underline">
              User Data Deletion
            </Link>{" "}
            page.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">9. Your rights</h2>
          <p>
            You may access, correct, export, or delete your personal data at any time.
            Contact us using the details below and we will respond promptly.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">10. Changes to this policy</h2>
          <p>
            We may update this Privacy Policy from time to time. If we make material
            changes, we will update the date above.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">11. Contact us</h2>
          <p>
            Questions about this Privacy Policy? Email us at{" "}
            <a href="mailto:hello@nextreport.net" className="text-accent hover:underline">
              hello@nextreport.net
            </a>
            .
          </p>
        </section>
      </div>
      </main>
    </>
  );
}
