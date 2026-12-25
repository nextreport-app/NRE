import "@/app/marketing-detail.css";
import { MarketingPageIcon } from "@/components/marketing/page-icon";
import Link from "next/link";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { PublicNav } from "@/components/public-nav";
import { BetaBanner } from "@/components/beta-banner";
import { ContactForm } from "@/components/contact-form";
import { JsonLd } from "@/components/json-ld";
import { organizationPageJsonLd, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Contact and support",
  description:
    "Questions about NextReport? Email hello@nextreport.net — demos, pricing, billing, or product help. We reply within one business day.",
  path: "/contact",
});

export default async function ContactPage() {
  const session = await auth();
  const loggedIn = !!session?.user;

  return (
    <>
      <JsonLd data={organizationPageJsonLd("/contact")} />
      <BetaBanner />
      <PublicNav loggedIn={loggedIn} />
      <main className="nre-marketing-detail nre-detail-contact mx-auto w-full max-w-[600px] flex-1 px-6 py-16 pb-24 sm:pb-16">
        <div className="nre-detail-intro text-center">
          <MarketingPageIcon name="contact" />
          <h1 className="text-3xl font-semibold text-white">Contact NextReport</h1>
          <p className="mt-4 text-sm leading-relaxed text-ink-secondary">
            Need help with a report, a reporting routine, your dashboards or Content Coach? We will respond
            within one business day. Want a live product walkthrough?{" "}
            <Link href="/book-demo" className="text-accent-orange underline underline-offset-4 hover:decoration-2">
              Book a demo
            </Link>{" "}
            instead.
          </p>
          <p className="mt-3 text-sm text-ink-muted">
            Or email us directly:{" "}
            <a href="mailto:hello@nextreport.net" className="text-accent-orange underline underline-offset-4 hover:decoration-2">
              hello@nextreport.net
            </a>
          </p>
        </div>

        <p className="mt-10 text-center text-sm text-ink-muted">
          WhatsApp is optional — add it if you want a faster reply there. We respond by email within one business day.
        </p>

        <div className="mt-6">
          <ContactForm />
        </div>

        <section className="nre-contact-feedback-callout mt-8 rounded-lg border border-navy-border bg-navy-panel/60 p-5 text-left">
          <h2 className="text-base font-semibold text-white">Product feedback</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Ideas, UX notes, or &quot;I wish the tool could…&quot; — use subject{" "}
            <span className="font-medium text-white">Product Feedback</span> in the form above, or{" "}
            <Link href="/feedback" className="text-accent-orange underline underline-offset-4 hover:decoration-2">
              open the feedback page
            </Link>
            .
          </p>
        </section>
      </main>
    </>
  );
}
