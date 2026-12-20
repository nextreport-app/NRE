import Link from "next/link";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { PublicNav } from "@/components/public-nav";
import { BetaBanner } from "@/components/beta-banner";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Terms of Service",
  description: "NextReport terms of service for agencies using automated Meta Ads reporting.",
  path: "/terms",
});

export default async function TermsPage() {
  const session = await auth();
  const loggedIn = !!session?.user;

  return (
    <>
      <BetaBanner />
      <PublicNav loggedIn={loggedIn} />
      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-16">
      <Link href="/" className="text-sm text-accent hover:underline">
        ← Back to NextReport
      </Link>

      <h1 className="mt-6 text-3xl font-semibold text-white">Terms of Service</h1>
      <p className="mt-2 text-sm text-ink-muted">Effective date: October 27, 2026</p>

      <div className="mt-8 space-y-8 text-sm leading-relaxed text-ink-secondary">
        <p>
          These Terms of Service (&ldquo;Terms&rdquo;) govern your use of NextReport,
          the web application available at{" "}
          <span className="text-white">nextreport.net</span> (the
          &ldquo;Service&rdquo;), operated by NextReport (&ldquo;we,&rdquo;
          &ldquo;us,&rdquo; or &ldquo;our&rdquo;). By creating an account or using the
          Service, you agree to these Terms.
        </p>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">1. The Service</h2>
          <p>
            NextReport lets you import performance data through a read-only Meta Ads connection or upload performance exports and
            generates branded PowerPoint reports from that data, optionally including
            AI-written insights through configured AI providers.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">2. Your account</h2>
          <p>
            You&apos;re responsible for maintaining the confidentiality of your login
            credentials and for all activity under your account. Notify us immediately
            at{" "}
            <a href="mailto:hello@nextreport.net" className="text-accent hover:underline">
              hello@nextreport.net
            </a>{" "}
            if you suspect unauthorised use.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">3. Your content</h2>
          <p>
            You retain all rights to the data you upload and the reports NextReport
            generates for you. You&apos;re responsible for having the necessary rights
            and permissions to upload and process that data, and for the accuracy of
            any third-party API keys you provide.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">4. Acceptable use</h2>
          <p>You agree not to:</p>
          <ul className="mt-2 list-inside list-disc space-y-1.5">
            <li>use the Service for any unlawful purpose;</li>
            <li>attempt to gain unauthorised access to other accounts or our systems;</li>
            <li>upload malicious files or content that infringes on others&apos; rights; or</li>
            <li>interfere with or disrupt the integrity or performance of the Service.</li>
          </ul>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">Plans, billing and fair use</h2>
          <p>The seven-day trial includes up to 3 active client workspaces and 10 generated reports. Freelancer includes up to 10 active clients, Agency up to 50, and Agency Plus up to 100. Each workspace represents one brand. Deleting a client frees a slot and removes its report history and live links.</p>
          <p className="mt-2">Paid plans have no monthly report quota, subject to the technical limits shown on <Link href="/pricing" className="text-accent underline">Pricing</Link>. Generation is limited to one report at a time per account and shared service capacity. Account resale, sharing a subscription across unrelated agencies, automated bulk generation and attempts to evade safeguards are not included. Contact us for larger workloads.</p>
          <p className="mt-2">Recurring subscriptions renew until cancelled. A checkout described as a one-time payment purchases only its stated period and does not renew automatically. Cancelling renewal preserves already paid access until the paid-through date. Contact hello@nextreport.net for billing errors or plan changes.</p>
          <p className="mt-2">Report storage defaults to 7 days, with available retention settings depending on plan. Download reports you need to retain. Verify your account email before adding clients or generating reports.</p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">5. AI-generated content</h2>
          <p>
            Where you enable AI-written insights, that content is generated by
            third-party AI providers (such as Anthropic or Google Gemini) configured for the Service. We do not guarantee the accuracy of AI-generated text, and you
            should review report content before sharing it with clients.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">6. Third-party services</h2>
          <p>
            The Service relies on third-party infrastructure providers, including
            Hostinger, Vercel Blob, Supabase, Google, Anthropic, and Google Gemini. Your use of the Service
            is also subject to those providers&apos; own terms where applicable.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">7. Disclaimer and limitation of liability</h2>
          <p>
            The Service is provided &ldquo;as is&rdquo; without warranties of any
            kind. To the fullest extent permitted by law, NextReport is not liable for
            any indirect, incidental, or consequential damages arising from your use
            of the Service.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">8. Termination</h2>
          <p>
            You may stop using the Service and delete your account at any time. We may
            suspend or terminate accounts that violate these Terms.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">9. Changes to these Terms</h2>
          <p>
            We may update these Terms from time to time. Continued use of the Service
            after changes take effect constitutes acceptance of the updated Terms.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">10. Governing law</h2>
          <p>These Terms are governed by the laws of India.</p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-medium text-white">11. Contact us</h2>
          <p>
            Questions about these Terms? Email us at{" "}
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
