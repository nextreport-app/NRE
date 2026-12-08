import { reportReturnHref } from "@/lib/report-workflow";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ScheduledReportsCard } from "@/components/scheduled-reports-card";

export default async function ClientSchedulesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ back?: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.id) notFound();
  const client = await prisma.client.findFirst({
    where: { id, userId: session.user.id },
    select: { id: true, accountName: true },
  });
  if (!client) notFound();

  const back = (await searchParams)?.back;
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl text-dash-ink">
      <Link
        href={back ? reportReturnHref(back, id) : "/clients"}
        className="inline-flex min-h-11 items-center text-sm text-dash-ink-secondary hover:text-dash-ink"
      >
        {back ? "← Back to scheduled reports" : "← Back to My Clients"}
      </Link>
      <h1 className="mt-3 break-words text-2xl font-bold">
        Automate reporting · {client.accountName}
      </h1>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        Save your reporting workflow once. Review each scheduled report before
        sending.
      </p>
      <Link
        href="/reports?tab=scheduled"
        className="my-5 inline-flex min-h-11 items-center rounded-xl border border-dash-border bg-dash-card px-4 py-2 text-sm font-medium hover:border-dash-accent"
      >
        Review reports →
      </Link>
      <ScheduledReportsCard
        key={client.id}
        clientId={client.id}
        clientName={client.accountName}
        returnHref={`/clients/${id}/schedules${back ? "?back=" + encodeURIComponent(reportReturnHref(back, id)) : ""}`}
      />
    </div>
  );
}
