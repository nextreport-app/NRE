"use client";
import { ReportAccess } from "@/components/report-access";

import { ReportManagementActions } from "./report-management-actions";
import { useEffect, useRef } from "react";
import Link from "./intent-link";
import { copyReportLink, useReportLinkStatus } from "./report-link-copy";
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
  scheduled=false,
}: {
  clientId: string;
  reportId: string;
  shareToken: string | null;
  pending: boolean;
  hasFile: boolean;
  back: string;
  slidesUrl?: string | null;
  editable?: boolean;
  scheduled?:boolean;
}) {
  const status = useReportLinkStatus(reportId);
  const copied = status === "copied";
  const menuRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node))
        menuRef.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menuRef.current?.open) {
        menuRef.current.open = false;
        menuRef.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const primary = pending
    ? reportPreviewHref(clientId, reportId, back)
    : shareToken
      ? `/r/${encodeURIComponent(shareToken)}`
      : reportPreviewHref(clientId, reportId, back);
  return (
    <div className="nre-report-library-actions">
      {!pending && shareToken ? <div className="nre-report-split-action">
        <a href={primary} target="_blank" rel="noopener noreferrer" className="nre-report-split-view">View report</a>
        <button
          type="button"
          className="nre-report-split-copy"
          aria-label={copied ? "Report link copied" : "Copy report link"}
          title={copied ? "Link copied" : "Copy report link"}
          onClick={() => copyReportLink(reportId, shareToken)}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{copied?<path d="m5 12 4 4L19 6"/>:<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/>}</svg><span className="sr-only" role="status">{copied?"Link copied":""}</span>
        </button>
      </div> : (
      <a
        className="nre-report-action-primary"
        href={primary}
        target={pending ? undefined : "_blank"}
        rel={pending ? undefined : "noopener noreferrer"}
      >
        {pending ? "Review draft" : "View report"}
        {!pending && (
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M14 3h7v7M21 3 10 14M10 3H3v18h18v-7" />
          </svg>
        )}
      </a>
      )}
      {!pending && <Link className="nre-report-action-secondary" href={scheduled?`/reports?tab=scheduled&client=${encodeURIComponent(clientId)}`:reportPreviewHref(clientId,reportId,back)}>Review &amp; send</Link>}
      {!pending && hasFile && (
        <a
          className="nre-report-action-secondary"
          href={`/api/reports/${reportId}/download`}
        >
          Download PPTX
        </a>
      )}
      <ReportAccess reportId={reportId} />
      <details ref={menuRef} className="nre-report-menu">
        <summary aria-label="Manage report">
          Manage <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        <div>
          {editable && (
            <Link
              href={`/clients/${clientId}/reports/${reportId}/copy?from=${pending ? "scheduled" : "reports"}&back=${encodeURIComponent(back)}`}
            >
              Edit browser report
            </Link>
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
            <ReportManagementActions
              clientId={clientId}
              reportId={reportId}
            />
          )}
        </div>
      </details>
      {status === "failed" && <span role="status">Could not copy. Open the report to copy its address.</span>}
    </div>
  );
}
