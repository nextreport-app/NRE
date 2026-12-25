import { notFound } from "next/navigation";
import { activeArchiveByToken } from "@/lib/report-archives/service";
import { ArchivedReportView } from "@/components/archived-report-view";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Saved performance report",
  description: "View the saved report shared with you.",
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
      <ArchivedReportView
        summaryJson={a.summaryJson}
        currency={a.currency}
        timezone={a.timezone}
        shareToken={`a/${token}`}
      />
    </>
  );
}
