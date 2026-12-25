import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { ownedArchive } from "@/lib/report-archives/service";
import { ArchivedReportView } from "@/components/archived-report-view";
import { ArchiveSharingAction } from "@/components/report-archive-actions";
export const metadata = {
  title: "Saved report copy",
  description: "Review a saved version of a report and manage its share link.",
};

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
      <div className="mx-auto max-w-6xl space-y-3 px-4 py-5 [overflow-wrap:anywhere]">
        <Link href="/reports?tab=library" className="underline">
          ← Report library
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
              ? "Prepared for email delivery. Acceptance is unconfirmed"
              : `Preserved ${a.availableAt!.toISOString().slice(0, 10)} UTC`}{" "}
          · available until {a.expiresAt.toISOString().slice(0, 10)} UTC. Later edits to the original report won’t change this saved copy or its PowerPoint.
        </p>
        <a
          className="inline-flex min-h-10 items-center rounded border border-dash-border px-3 font-semibold"
          href={`/api/report-archives/${a.id}/download`}
        >
          Download saved PowerPoint
        </a>
        <ArchiveSharingAction
          key={a.id}
          id={a.id}
          shared={!a.revokedAt}
          publicToken={a.publicToken}
        />
      </div>
      <ArchivedReportView
        coverAsSection
        summaryJson={a.summaryJson}
        currency={a.currency}
        timezone={a.timezone}
        shareToken={`owner/${a.id}`}
      />
    </>
  );
}
