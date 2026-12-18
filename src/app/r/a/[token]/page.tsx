import { notFound } from "next/navigation";
import { activeArchiveByToken } from "@/lib/report-archives/service";
import { ArchivedReportView } from "@/components/archived-report-view";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Preserved report — NextReport",
  robots: { index: false, follow: false },
};
export default async function ArchivedSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params,
    a = await activeArchiveByToken(token);
  if (!a) notFound();
  return (
    <>
      <div className="mx-auto max-w-6xl p-4 text-sm">
        <p>
          This is a preserved report copy · available until{" "}
          {a.expiresAt.toISOString().slice(0, 10)} UTC.
        </p>
        <a
          className="mt-2 inline-flex min-h-10 items-center rounded border px-3 font-semibold"
          href={`/api/r/a/${token}/download`}
        >
          Download preserved PowerPoint
        </a>
      </div>
      <ArchivedReportView
        summaryJson={a.summaryJson}
        currency={a.currency}
        timezone={a.timezone}
        shareToken={`a/${token}`}
      />
    </>
  );
}
