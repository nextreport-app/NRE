import { formatClientTimestamp } from "@/lib/client-date-format";
import Link from "next/link";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { SupportTicketForm } from "@/components/support-ticket-form";

export const metadata: Metadata = {
  title: "Support",
  description: "Submit a support request or check previous requests.",
  robots: { index: false, follow: false },
};

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string; reportId?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) notFound();

  const params = await searchParams;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true },
  });
  if (!user) notFound();

  const clients = await prisma.client.findMany({
    where: { userId: session.user.id },
    select: { id: true, accountName: true },
    orderBy: { accountName: "asc" },
  });

  const reports = await prisma.report.findMany({
    where: { client: { userId: session.user.id } },
    select: { id: true, displayName: true, fileName: true, createdAt: true, client: { select: { accountName: true, currency: true, timezone: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const reportOptions = reports.map((r) => ({
    id: r.id,
    label: `${r.client.accountName} — ${r.displayName ?? r.fileName ?? "Report"} (${formatClientTimestamp(r.createdAt, r.client.currency, r.client.timezone, false)})`,
  }));

  return (
    <div className="nre-support-page mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold text-dash-ink">Raise a support ticket</h1>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        Tell us which page you were on, what you expected and what happened.
        Leave out passwords, access tokens and client contact details.
      </p>

      <div className="nre-page-card mt-6 rounded-lg border border-dash-border bg-dash-card p-6">
        <SupportTicketForm
          defaultName={user.name}
          defaultEmail={user.email}
          clients={clients}
          reports={reportOptions}
          defaultClientId={params.clientId}
          defaultReportId={params.reportId}
        />
      </div>

      <p className="mt-6 text-sm text-dash-ink-secondary">
        Prefer WhatsApp?{" "}
        <Link href="https://wa.me/918882578327" target="_blank" rel="noopener noreferrer" className="text-dash-accent hover:underline">
          Chat with us
        </Link>
        {" · "}
        Email{" "}
        <a href="mailto:hello@nextreport.net" className="text-dash-accent hover:underline">
          hello@nextreport.net
        </a>
      </p>
    </div>
  );
}
