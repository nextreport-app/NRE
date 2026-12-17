import "../workspace-report-polish.css";
import { isVerifiedAdminAccount } from "@/lib/admin-access";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
export const metadata: Metadata = { robots: { index: false, follow: false } };
import { EmailVerificationBanner } from "@/components/email-verification-banner";
import { ConnectionWorkflow } from "@/components/connection-workflow";
import { PerformanceWarmup } from "@/components/performance-warmup";
import { PerformanceCacheProvider } from "@/components/performance-cache-provider";
import { Nav } from "@/components/nav";
import { TrialBanner } from "@/components/trial-banner";
import { ToastProvider } from "@/components/toast";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSubscriptionStatus } from "@/lib/subscription";
import { APP_SHELL_CLASS } from "@/lib/site-theme";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const user = session?.user
    ? await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          email: true,
          planId: true,
          trialEndsAt: true,
          paidThrough: true,
          emailVerified: true,
        },
      })
    : null;
  const clients = await prisma.client.findMany({
    where: { userId: session.user.id },
    select: {
      id: true,
      accountName: true,
      metaAdAccountId: true,
      ga4PropertyId: true,
      gscSiteUrl: true,
    },
  });
  const status = user ? getSubscriptionStatus(user) : null;
  return (
    <ToastProvider>
      <PerformanceCacheProvider
        key={session.user.id}
        viewerId={session.user.id}
      >
        <PerformanceWarmup clients={clients} />
        <ConnectionWorkflow viewerId={session.user.id} />
        <div className={`${APP_SHELL_CLASS} flex min-h-screen flex-1 flex-col`}>
          <Nav admin={isVerifiedAdminAccount(user, session.user.email)} />
          {user && !user.emailVerified && <EmailVerificationBanner />}
          {status && <TrialBanner status={status} />}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
            {children}
          </main>
        </div>
      </PerformanceCacheProvider>
    </ToastProvider>
  );
}
