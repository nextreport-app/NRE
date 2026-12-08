"use client";
import { ReportManagementActions } from "./report-management-actions";
import { useState } from "react";
import Link from "next/link";
import { buildShareReportAbsoluteUrl } from "@/lib/report-share-url";
import { reportPreviewHref } from "@/lib/report-workflow";
export function ReportLibraryActions({
  clientId,
  reportId,
  shareToken,
  pending,
  hasFile,
  back,
  slidesUrl,
  editable = true,
}: {
  clientId: string;
  reportId: string;
  shareToken: string | null;
  pending: boolean;
  hasFile: boolean;
  back: string;
  slidesUrl?: string | null;
  editable?: boolean;
}) {
  const [copied, setCopied] = useState(false),
    [error, setError] = useState(false);
  const primary = pending
    ? reportPreviewHref(clientId, reportId, back)
    : shareToken
      ? `/r/${encodeURIComponent(shareToken)}`
      : reportPreviewHref(clientId, reportId, back);
  return (
    <div className="nre-report-library-actions">
      <a
        className="nre-report-action-primary"
        href={primary}
        target={pending ? undefined : "_blank"}
        rel={pending ? undefined : "noopener noreferrer"}
      >
        {pending ? "Review draft" : "View report"}
        {!pending && <span aria-hidden="true">↗</span>}
      </a>
      {!pending && hasFile && (
        <a
          className="nre-report-action-secondary"
          href={`/api/reports/${reportId}/download`}
        >
          Download PPTX
        </a>
      )}
      <details className="nre-report-more">
        <summary>More options</summary>
        <div>
          {editable && (
            <Link
              href={`/clients/${clientId}/reports/${reportId}/copy?from=${pending ? "scheduled" : "reports"}&back=${encodeURIComponent(back)}`}
            >
              Edit browser report
            </Link>
          )}
          {!pending && shareToken && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    buildShareReportAbsoluteUrl(shareToken),
                  );
                  setCopied(true);
                  setError(false);
                } catch {
                  setError(true);
                }
              }}
            >
              {copied ? "Link copied" : "Copy browser link"}
            </button>
          )}
          {!pending &&
            slidesUrl &&
            (slidesUrl.startsWith("https://docs.google.com/") ||
              slidesUrl.startsWith("https://drive.google.com/")) && (
              <a href={slidesUrl} target="_blank" rel="noopener noreferrer">
                Open in Drive ↗
              </a>
            )}
          {!pending && (
            <ReportManagementActions clientId={clientId} reportId={reportId} />
          )}
          {error && <span role="status">Could not copy the link.</span>}
        </div>
      </details>
    </div>
  );
}
