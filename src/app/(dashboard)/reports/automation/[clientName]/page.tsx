import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import { automationHref } from "@/lib/report-schedules/navigation";
import { ScheduledReportsCard } from "@/components/scheduled-reports-card";
export default async function AutomationPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientName: string }>;
  searchParams: Promise<{ client?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const [{ clientName }, { client: id }] = await Promise.all([
    params,
    searchParams,
  ]);
  if (!id) notFound();
  const client = await prisma.client.findFirst({
    where: { id, userId: session.user.id },
    select: { id: true, accountName: true },
  });
  if (!client) notFound();
  if (clientName !== client.accountName)
    redirect(automationHref(client.id, client.accountName));
  return (
    <div className="nre-automation-page mx-auto max-w-4xl space-y-6">
      <Link
        href="/clients"
        className="inline-flex min-h-11 items-center text-sm font-semibold text-dash-accent"
      >
        ← My clients
      </Link>
      <header className="nre-automation-hero">
        <p className="text-xs font-semibold uppercase tracking-widest">
          Automate reporting
        </p>
        <h1 className="mt-2 text-3xl font-bold">{client.accountName}</h1>
        <p className="mt-3">
          Set up your report once. Get a fresh draft when it’s due, then review
          and send.
        </p>
      </header>
      <ScheduledReportsCard
        clientId={client.id}
        clientName={client.accountName}
      />
    </div>
  );
}
