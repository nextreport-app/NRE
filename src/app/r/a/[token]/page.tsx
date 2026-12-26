import {
  reportBrandingFromShareJson,
  sharePageTitleSuffix,
} from "@/lib/report-branding";
import { cache } from "react";
import { reportShareMetadata } from "@/lib/report-share-metadata";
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
  if (!archive) return { title: "Report not found", robots: { index: false, follow: false } };
  let summary: unknown;
  if (archive.summaryJson) {
    try {
      summary = JSON.parse(archive.summaryJson);
    } catch {
      /* Older reports may have no saved branding. */
    }
  }
  const branding = reportBrandingFromShareJson(summary);
  const suffix = branding.mode === "hidden" ? "" : sharePageTitleSuffix(branding);
  const title = [performanceTitle(archive.reportPlatform), suffix].filter(Boolean).join(" | ");
  return reportShareMetadata(title, "View the saved report shared with you.", branding);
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
