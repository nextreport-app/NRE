import {
  reportBrandingFromShareJson,
  sharePageTitleSuffix,
} from "@/lib/report-branding";
import { cache } from "react";
import { performanceTitle } from "@/lib/performance-reports/titles";
import { notFound } from "next/navigation";
import { activeArchiveByToken } from "@/lib/report-archives/service";
import { ArchivedReportView } from "@/components/archived-report-view";
export const dynamic = "force-dynamic";
const getActive = cache((token: string) => activeArchiveByToken(token));
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const archive = await getActive((await params).token);
  let suffix = "NextReport";
  if (archive?.summaryJson) {
    try {
      const branding = reportBrandingFromShareJson(
        JSON.parse(archive.summaryJson),
      );
      suffix = branding.mode === "hidden" ? "" : sharePageTitleSuffix(branding);
    } catch {
      /* Older reports may have no saved branding. */
    }
  }
  return {
    title: archive
      ? {
          absolute: [performanceTitle(archive.reportPlatform), suffix]
            .filter(Boolean)
            .join(" | "),
        }
      : "Report not found",
    description: "View the saved report shared with you.",
    robots: { index: false, follow: false },
  };
}
export default async function ArchivedSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params,
    a = await getActive(token);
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
