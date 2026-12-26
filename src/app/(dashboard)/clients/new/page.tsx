import { getVisitorCountryCode } from "@/lib/visitor-geo";
import { clientLocaleDefaults } from "@/lib/client-locale-defaults";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ClientForm } from "@/components/client-form";
import { PaywallScreen } from "@/components/paywall-screen";
import { UpgradePrompt } from "@/components/upgrade-prompt";
import { getClientCapacityUsage } from "@/lib/client-capacity";
import { getSubscriptionStatus } from "@/lib/subscription";

export const metadata = {
  title: "New client",
  description: "Create a client workspace and set its currency and time zone.",
};

export default async function NewClientPage({searchParams}: {searchParams: Promise<{task?: string}>}) {
  const seo = (await searchParams).task === "search-console";
  const session = await auth();
  if (!session?.user) notFound();

  const [user, capacity] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { defaultReportTemplate: true, name: true, email: true, planId: true, trialEndsAt: true, paidThrough: true, emailVerified: true },
    }),
    getClientCapacityUsage(session.user.id),
  ]);
  if (!user) notFound();

  if (!user.emailVerified) return <div className="mx-auto max-w-xl rounded-xl border border-dash-border bg-dash-card p-6"><h1 className="text-xl font-semibold text-dash-ink">Verify your email first</h1><p className="mt-3 text-sm leading-relaxed text-dash-ink-secondary">Use the verification link in your inbox, or resend it from the banner above. Then return here to add your first client.</p><Link href="/clients" className="mt-4 inline-block text-sm text-dash-accent">Back to your workspace →</Link></div>;
  const status = getSubscriptionStatus(user);

  if (status.isBlocked) {
    return (
      <PaywallScreen
        message="Your trial or paid access has ended. Choose a plan to continue."
        userEmail={user.email}
        userName={user.name}
      />
    );
  }

  if (status.clientLimit !== null && capacity.activeClientCount >= status.clientLimit) {
    return <UpgradePrompt clientLimit={status.clientLimit} userEmail={user.email} userName={user.name} />;
  }

  const country = await getVisitorCountryCode();
  const defaults = clientLocaleDefaults(country);
  return (
    <div className="nre-new-client mx-auto max-w-xl">
      <Link href="/clients" className="mb-4 inline-flex min-h-10 items-center text-sm font-semibold text-dash-accent hover:underline">← Back to My Clients</Link>
      <h1 className="mb-3 text-[24px] font-bold text-dash-ink">New client</h1>
      <p className="mb-5 text-sm leading-relaxed text-dash-ink-secondary">{seo ? "Create a workspace for this client, then connect Google Search Console and choose its site. No report import is needed." : "Choose your first task, then set the client’s currency and time zone. You can connect more sources later."}</p>
      <p className="nre-new-client-connections mb-5 rounded-lg border border-dash-border bg-dash-card px-4 py-3 text-xs text-dash-ink-secondary">Need to connect an account? <Link href="/account" target="_blank" rel="noopener noreferrer" className="font-medium text-dash-accent hover:underline">Manage connections in Account settings ↗</Link></p>
      <ClientForm initial={{ template: user.defaultReportTemplate, currency: defaults.currency, timezone: defaults.timezone }} detectedCountry={country ?? undefined} submitFullWidth createTask={seo ? "search-console" : "report"} showTemplatePicker={!seo} submitLabel={seo ? "Create client & choose site" : undefined} />
    </div>
  );
}
