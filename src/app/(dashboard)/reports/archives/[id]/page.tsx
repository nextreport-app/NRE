import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { ownedArchive } from "@/lib/report-archives/service";
import { ArchivedReportView } from "@/components/archived-report-view";
import { ArchiveSharingAction } from "@/components/report-archive-actions";
export default async function PreservedReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) notFound();
  const { id } = await params,
    a = await ownedArchive(id, session.user.id);
  if (!a) notFound();
  return (
    <>
      <div className="mx-auto max-w-6xl space-y-3 px-4 py-5">
        <Link href="/reports?tab=archives" className="underline">
          ← Preserved copies
        </Link>
        <h1 className="text-xl font-bold">
          {a.clientName} · {a.displayName ?? a.periodLabel}
        </h1>
        <p className="text-sm">
          {a.reportPlatform} · {a.reportType.toLowerCase().replaceAll("_", " ")}{" "}
          · {a.periodLabel}
        </p>
        <p className="text-sm">
          {a.sentAt
            ? `Last email accepted ${a.sentAt.toISOString().slice(0, 10)} UTC`
            : a._count.deliveries
              ? "Prepared for email delivery; acceptance is not recorded"
              : `Preserved ${a.availableAt!.toISOString().slice(0, 10)} UTC`}{" "}
          · available until {a.expiresAt.toISOString().slice(0, 10)} UTC. This
          copy keeps its saved report content and PowerPoint; later report edits
          do not update it.
        </p>
        <a
          className="inline-flex min-h-10 items-center rounded border border-dash-border px-3 font-semibold"
          href={`/api/report-archives/${a.id}/download`}
        >
          Download preserved PowerPoint
        </a>
        <ArchiveSharingAction
          key={a.id}
          id={a.id}
          shared={!a.revokedAt}
          publicToken={a.publicToken}
        />
      </div>
      <ArchivedReportView
        summaryJson={a.summaryJson}
        currency={a.currency}
        timezone={a.timezone}
        shareToken={`owner/${a.id}`}
      />
    </>
  );
}
