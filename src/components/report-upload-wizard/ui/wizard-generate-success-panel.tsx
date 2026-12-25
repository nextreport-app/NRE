/* eslint-disable @next/next/no-html-link-for-pages -- Client switching intentionally loads a fresh document so the completed wizard cannot survive navigation. */
"use client";
import { DriveExportOptions, type useDriveOptions } from "@/components/drive-export-options";
import {ReportSendPanel} from "@/components/report-send-panel";
import type { DriveConnectionStatus } from "@/lib/drive-connection-status";
import {WIZARD_REPORT_ACTIONS} from "@/components/report-export-styles";
import { OperationProgressRing } from "@/components/operation-progress-ring";
import {ReportDownloadLink} from "@/components/report-download-link";
import { formatClientTimestamp } from "@/lib/client-date-format";

import { WizardReportHelp } from "./wizard-report-help";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  CopyIcon,
  GoogleDriveIcon,
  LinkIcon,
  MailIcon,
  PptxDownloadIcon,
  SlackBrandIcon,
  TeamsBrandIcon,
  TelegramBrandIcon,
  WhatsAppBrandIcon,
} from "./icons";
import { useWizardCopy } from "@/hooks/use-wizard-copy";
import type { DriveView } from "../types";
import {
  buildClientReportGmailShareUrl,
  buildClientReportSlackShareUrl,
  buildClientReportTeamsShareUrl,
  buildClientReportWhatsAppShareUrl,
  buildShareReportAbsoluteUrl,
  buildTelegramShareUrl,
  type ClientReportShareMessageInput,
} from "../utils";
import { formatRelativeReportDate } from "@/lib/client-display";
import type { ReportTypeValue } from "../types";

const chipClass=WIZARD_REPORT_ACTIONS.chip;
const primaryActionClass=WIZARD_REPORT_ACTIONS.primary;
const secondaryExportClass=WIZARD_REPORT_ACTIONS.secondary;

const sectionTitleClass =
  "text-sm font-semibold text-dash-ink";

function formatGeneratedAt(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

type WizardGenerateSuccessPanelProps = {
  clientCurrency?: string;
  clientTimezone?: string;
  clientName: string;
  clientId: string;
  reportId: string | null;
  reportTitle: string;
  reportType: ReportTypeValue;
  reportTypeLabel: string;
  wizardSharePlatformLabel: string;
  slideCount: number;
  dateRangeLabel: string;
  downloadUrl: string;
  shareToken: string | null;
  publishedAt: string | null;
  generatedAt: string | null;
  clientShareMessageCopied: boolean;
  shareLinkCopied: boolean;
  onCopyClientShareMessage: () => void;
  onCopyShareLink: () => void;
  persistGenerateSnapshot: (args: { reportId: string; downloadUrl: string; shareToken: string }) => void;
  hasGoogleDriveConnected: boolean;
  driveConnection?: DriveConnectionStatus;
  driveSwitching?: boolean;
  driveSwitchError?: string | null;
  onUseSharedDrive?: () => void;
  driveView: DriveView;
  driveSaving: boolean;
  driveProgress?: number;
  driveOptions?: ReturnType<typeof useDriveOptions>;
  handleSaveButtonClick: () => void;
  rememberedFolder: { name: string } | null;
  setDriveView: (v: DriveView) => void;
  onEditDriveFolder?: () => void;
  copied: boolean;
  driveSaveUrl: string | null;
  handleCopyLink: () => void;
  handleGenerateAnother: () => void;
  generatedWithCsvMismatch?: boolean;
  generatedWithCsvVerifySkipped?: boolean;
  children?: ReactNode;
};

export function WizardGenerateSuccessPanel({
  clientCurrency, clientTimezone,
  clientName,
  clientId,
  reportId,
  reportTitle,
  reportType,
  reportTypeLabel,
  wizardSharePlatformLabel,
  slideCount,
  dateRangeLabel,
  downloadUrl,
  shareToken,
  publishedAt,
  generatedAt,
  clientShareMessageCopied,
  shareLinkCopied,
  onCopyClientShareMessage,
  onCopyShareLink,
  persistGenerateSnapshot,
  hasGoogleDriveConnected,
  driveConnection, driveSwitching, driveSwitchError, onUseSharedDrive,
  driveView,
  driveSaving,
  driveProgress,
  driveOptions,
  handleSaveButtonClick,
  rememberedFolder,
  setDriveView,
  onEditDriveFolder,
  copied,
  driveSaveUrl,
  handleCopyLink,
  handleGenerateAnother,
  generatedWithCsvMismatch = false,
  generatedWithCsvVerifySkipped = false,
  children,
}: WizardGenerateSuccessPanelProps) {
  const copy = useWizardCopy();
  const connectDriveHref = driveConnection?.source === "shared"
    ? "/api/google-drive/connect"
    : `/api/google-drive/connect?clientId=${encodeURIComponent(clientId)}`;
  const canUseSharedDrive = !hasGoogleDriveConnected && driveConnection?.source === "client" && driveConnection.sharedAvailable && onUseSharedDrive;
  const reportUrl = shareToken ? buildShareReportAbsoluteUrl(shareToken) : null;
  const shareDateLabel = dateRangeLabel || "this period";
  const showDriveCollapsed = !!(hasGoogleDriveConnected && (driveView === "collapsed" || driveView === "success"));
  const shareInput: ClientReportShareMessageInput | null = reportUrl
    ? {
        clientName,
        reportTitle,
        reportTypeLabel,
        platformLabel: wizardSharePlatformLabel,
        dateRangeLabel: shareDateLabel,
        reportUrl,
      }
    : null;

  const previewHref =
    reportId && shareToken
      ? `/clients/${clientId}/reports/${reportId}/copy?from=generate`
      : null;

  function persistSnapshotIfReady() {
    if (reportId && shareToken) {
      persistGenerateSnapshot({ reportId, downloadUrl, shareToken });
    }
  }


  return (
    <>
    <div className="nre-wizard-generate-success overflow-hidden rounded-xl border bg-dash-card shadow-sm nre-dash-surface">
      {/* Section A — success header */}
      <div className="nre-wizard-generate-success__header relative border-b border-dash-border px-4 py-5 sm:px-6" role="status">
        <span className="nre-success-spark" aria-hidden="true">✦</span>
        <div className="flex items-start gap-3 sm:gap-4">
          <div className="nre-wizard-generate-success__icon flex h-10 w-10 shrink-0 items-center justify-center" aria-hidden="true">
            <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" fill="currentColor" /><path d="m8 12 2.5 2.5L16 9" stroke="#fff" /></svg>
          </div>
          <div className="min-w-0 flex-1 text-left">
            <p className="nre-success-kicker">NICELY DONE</p>
            <h1 className="nre-wizard-generate-success__title text-[19px] font-semibold leading-tight sm:text-[22px]">
              Report ready
            </h1>
            <p className="nre-success-celebration">One less task. One client-ready report.</p>
            <dl className="nre-wizard-generate-success__meta mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-snug sm:text-[13px]">
              <div className="w-full">
                <dt className="sr-only">Report title</dt>
                <dd className="font-medium text-dash-ink">{reportTitle}</dd>
              </div>
              {dateRangeLabel ? (
                <div className="w-full">
                  <dt className="sr-only">Reporting period</dt>
                  <dd>{dateRangeLabel}</dd>
                </div>
              ) : null}
              {slideCount > 0 ? (
                <div>
                  <dt className="sr-only">Slides</dt>
                  <dd className="inline-flex rounded-full border border-dash-border bg-dash-card/60 px-2 py-0.5 text-xs font-medium text-dash-ink">
                    {slideCount} slide{slideCount === 1 ? "" : "s"}
                  </dd>
                </div>
              ) : null}
              {generatedAt ? (
                <div>
                  <dt className="sr-only">Generated</dt>
                  <dd>Generated {clientCurrency ? formatClientTimestamp(generatedAt, clientCurrency, clientTimezone) : formatGeneratedAt(generatedAt)}</dd>
                </div>
              ) : null}
            </dl>

          </div>
        </div>
      </div>

      <div className="nre-wizard-success-body space-y-5 p-4 sm:p-5">
        {generatedWithCsvMismatch ? (
          <div className="nre-wizard-callout-warn rounded-lg px-4 py-3.5">
            <p className="nre-wizard-callout-warn__title text-[14px] font-semibold">
              {copy.csvMismatchShareWarningTitle}
            </p>
            <p className="nre-wizard-callout-warn__body mt-1.5 text-[13px] leading-relaxed">
              {copy.csvMismatchShareWarningBody}
            </p>
          </div>
        ) : null}

        {!generatedWithCsvMismatch && generatedWithCsvVerifySkipped ? (
          <div className="nre-wizard-callout-neutral rounded-lg px-4 py-3.5">
            <p className="nre-wizard-callout-neutral__title text-[14px] font-semibold">
              {copy.csvSkippedShareWarningTitle}
            </p>
            <p className="nre-wizard-callout-neutral__body mt-1.5 text-[13px] leading-relaxed">
              {copy.csvSkippedShareWarningBody}
            </p>
          </div>
        ) : null}

        {publishedAt ? (
          <div className="nre-wizard-generate-success__published rounded-lg border px-4 py-3 text-[13px] sm:text-[14px]">
            Published {formatRelativeReportDate(publishedAt)} — the live link reflects your published copy.
          </div>
        ) : null}

        {/* Section B — review and export */}
        <section aria-labelledby="success-review-heading">
          <h3 id="success-review-heading" className="sr-only">Review and download</h3>
          {hasGoogleDriveConnected && !driveSaveUrl && driveOptions && (
            <DriveExportOptions options={driveOptions} disabled={driveSaving} />
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start">
            <ReportDownloadLink circularProgress key={downloadUrl} href={downloadUrl} className={primaryActionClass} containerClassName="flex min-w-0 flex-1 flex-col">
              <PptxDownloadIcon />
              Download PPTX
            </ReportDownloadLink>
            {hasGoogleDriveConnected ? (driveSaveUrl && !driveSaving ? (
              <a href={driveSaveUrl} target="_blank" rel="noopener noreferrer" className={`${secondaryExportClass} nre-report-access-action nre-report-drive-secondary`}>
                <GoogleDriveIcon monochrome />
                Open in Drive
              </a>
            ) : <button type="button" onClick={handleSaveButtonClick} disabled={driveSaving} aria-busy={driveSaving || undefined} className={`${secondaryExportClass} nre-report-access-action nre-report-drive-secondary`}>
                {driveSaving ? <OperationProgressRing progress={driveProgress} label="Saving report to Drive" /> : <GoogleDriveIcon monochrome />}
                {driveSaving ? "Saving…" : "Save to Drive"}
              </button>
            ) : canUseSharedDrive ? (
              <button type="button" onClick={onUseSharedDrive} disabled={driveSwitching} className={secondaryExportClass}>
                <GoogleDriveIcon />{driveSwitching ? "Updating Drive…" : "Use default Google Drive account"}
              </button>
            ) : <Link href={connectDriveHref} target="_blank" rel="noopener noreferrer" onClick={persistSnapshotIfReady} className={secondaryExportClass}><GoogleDriveIcon />{driveConnection?.source === "client" ? "Reconnect client Drive" : "Connect Google Drive"} ↗</Link>}
          </div>
          {driveConnection && (
            <p className="mt-2 text-xs text-dash-ink-secondary">
              {driveConnection.source === "shared" ? "Default Google Drive account" : "Client-specific Google Drive account"}
              {driveConnection.email ? ` · ${driveConnection.email}` : ""}
              {!hasGoogleDriveConnected && driveConnection.source === "client" ? ". This client’s connection needs attention. Your default Drive account is unchanged." : ""}
            </p>
          )}
          {driveSwitchError && <p role="alert" className="mt-2 text-sm text-red-600">{driveSwitchError}</p>}
          <p className="mt-3 text-xs leading-relaxed text-dash-ink-secondary">Edit your downloaded PPTX in PowerPoint or your saved Google Slides copy in Slides.</p>
        </section>

        {publishedAt && <p className="text-sm text-dash-ink-secondary">Published edits are live.</p>}
        {/* Section C — share with client */}
        {shareToken && reportUrl && shareInput ? (
          <section aria-labelledby="success-share-heading" className="nre-report-share space-y-3 rounded-lg border border-dash-border bg-dash-bg/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="success-share-heading" className="text-sm font-semibold text-dash-ink"><span aria-hidden="true" className="mr-2 inline-flex align-middle text-dash-accent"><LinkIcon /></span>Share browser report</h3>
              {previewHref ? <Link href={previewHref} className="text-sm font-medium text-dash-accent hover:underline" onClick={() => {
                persistGenerateSnapshot({ reportId: reportId!, downloadUrl, shareToken });
              }}>{reportType === "COMPARISON" ? "Review browser report" : "Edit browser report"}</Link> : null}
            </div>
            <p className="text-xs leading-relaxed text-dash-ink-secondary">Anyone with this link can view the report.</p>
            <label className="sr-only" htmlFor="wizard-live-report-url">
              Live report URL
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
              <div id="wizard-live-report-url" className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-dash-border bg-dash-sidebar px-3 py-1.5">
                <span className="min-w-0 flex-1 break-all font-mono text-[12px] text-dash-accent sm:text-[13px]">{reportUrl.replace(/^https?:\/\//, "")}</span>
                <button type="button" onClick={() => void onCopyShareLink()} title={shareLinkCopied ? "Link copied" : "Copy link"} aria-label={shareLinkCopied ? "Link copied" : "Copy link"} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-dash-accent transition-colors hover:bg-dash-border/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-accent">
                  {shareLinkCopied ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg> : <LinkIcon />}
                  <span className="sr-only" role="status">{shareLinkCopied ? "Link copied" : ""}</span>
                </button>
              </div>
              <a href={reportUrl} target="_blank" rel="noopener noreferrer" aria-label="View report (opens in a new tab)" title="Open report in a new tab" className="nre-report-access-action inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-dash-accent px-5 py-2.5 text-[14px] font-semibold text-dash-ink transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-accent">
                View
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3h7v7m0-7L10 14"/><path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/></svg>
              </a>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void onCopyClientShareMessage()}
                className={`${chipClass} nre-share-copy`}
                aria-live="polite"
              >
                <CopyIcon />
                {clientShareMessageCopied ? "Copied!" : "Copy message"}
              </button>
            </div>
            <details className="group rounded-lg border border-dash-border bg-dash-sidebar/40">
              <summary className="cursor-pointer list-none px-4 py-2.5 text-[13px] font-medium text-dash-ink-secondary marker:content-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-accent [&::-webkit-details-marker]:hidden">
                <span className="flex items-center justify-between gap-2">
                  More sharing options
                  <span className="text-[14px] leading-none transition-transform group-open:rotate-180" aria-hidden>
                    ▾
                  </span>
                </span>
              </summary>
              <div className="border-t border-dash-border px-4 py-3">
                <div className="flex flex-wrap gap-2">
                  <a href={buildClientReportWhatsAppShareUrl(shareInput)} target="_blank" rel="noopener noreferrer" className={`${chipClass} nre-share-whatsapp`}>
                    <WhatsAppBrandIcon />WhatsApp
                  </a>
                  <a href={buildClientReportGmailShareUrl(shareInput)} target="_blank" rel="noopener noreferrer" title="Open a Gmail draft with the report link" className={`${chipClass} nre-share-email`}>
                    <MailIcon />Open Gmail
                  </a>
                  <a
                    href={buildClientReportSlackShareUrl(shareInput)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${chipClass} nre-share-slack`}
                  >
                    <SlackBrandIcon />
                    Slack
                  </a>
                  <a href={buildTelegramShareUrl(reportUrl)} target="_blank" rel="noopener noreferrer" className={`${chipClass} nre-share-telegram`}>
                    <TelegramBrandIcon />
                    Telegram
                  </a>
                  <a
                    href={buildClientReportTeamsShareUrl(shareInput)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${chipClass} nre-share-teams`}
                  >
                    <TeamsBrandIcon />
                    Teams
                  </a>
                  {driveSaveUrl && driveOptions?.savedShared === true ? (
                    <button type="button" onClick={handleCopyLink} className={`${chipClass} nre-share-copy`}>
                      <CopyIcon />
                      {copied ? "Copied!" : "Copy Drive link"}
                    </button>
                  ) : null}
                </div>
              </div>
            </details>
          </section>
        ) : (
          <section>
            <p className="mb-2 text-[14px] text-dash-ink-secondary">Live link is still preparing. Your PPTX is ready to download.</p>

          </section>
        )}

        {/* Section D — save and organize */}
        <section aria-labelledby="success-drive-heading" className="space-y-2">
          {hasGoogleDriveConnected ? (
            <>
              <h3 id="success-drive-heading" className={`${sectionTitleClass} flex items-center gap-2`}><GoogleDriveIcon />Google Drive</h3>
              {showDriveCollapsed && (!driveOptions || driveOptions.folder) ? (
                <>
                  {rememberedFolder ? (
                    <p className="text-[13px] text-dash-ink-secondary">
                      Save location:{" "}
                      <span className="font-medium text-dash-ink">{rememberedFolder.name}</span>{" "}
                      <button
                        type="button"
                        onClick={() => (onEditDriveFolder ? onEditDriveFolder() : setDriveView("editing"))}
                        className="text-dash-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-accent"
                      >
                        Change
                      </button>
                    </p>
                  ) : (
                    <p className="text-[13px] text-dash-ink-secondary">
                      Choose a Google Drive folder for this report.{" "}
                      <button
                        type="button"
                        onClick={() => (onEditDriveFolder ? onEditDriveFolder() : setDriveView("editing"))}
                        className="text-dash-accent hover:underline"
                      >
                        Set folder
                      </button>
                    </p>
                  )}
                </>
              ) : null}
              {children}
            </>
          ) : (
            <div className="rounded-lg border border-dash-border bg-dash-bg/30 px-4 py-3">
              <h3 id="success-drive-heading" className="text-sm font-semibold text-dash-ink">Google Slides</h3>
              <p className="mt-2 text-sm leading-relaxed text-dash-ink-secondary">{canUseSharedDrive ? "Your default Drive account is connected. Use it above, or reconnect this client’s separate Drive below." : driveConnection?.source === "shared" ? "Connect your default Google Drive account once to use it across clients and save editable Google Slides copies." : "Connect Google Drive to save an editable Google Slides copy and choose its destination folder."}</p>
              <Link href={connectDriveHref} target="_blank" rel="noopener noreferrer" onClick={persistSnapshotIfReady} className="mt-3 inline-block text-sm font-medium text-dash-accent hover:underline">{driveConnection?.source === "client" ? "Reconnect client Drive" : "Connect default Google Drive account"} ↗</Link>
            </div>
          )}
        </section>

        {reportId && reportUrl && <ReportSendPanel key={reportId} reportId={reportId}/>}

        {/* Section E — continue working */}
        <section
          aria-labelledby="success-continue-heading"
          className="nre-success-next rounded-xl border border-dash-border p-4 sm:p-5"
        >
          <h3 id="success-continue-heading" className="text-sm font-semibold text-dash-ink">
            What’s next?
          </h3>

          <div className="nre-success-next-actions mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleGenerateAnother}
              aria-label={`Create another report for ${clientName}`}
              className={`${chipClass} nre-next-action nre-next-action-generate min-h-[48px] gap-2 whitespace-nowrap rounded-xl`}
            >
              <svg aria-hidden="true" className="shrink-0" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
              Create another report
            </button>
            <a href="/clients" onClick={persistSnapshotIfReady} className={`${chipClass} nre-next-action nre-next-action-clients min-h-[48px] gap-2 whitespace-nowrap rounded-xl`}>
              <svg aria-hidden="true" className="shrink-0" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m3-13v6m-3-3h6"/></svg>
              Choose another client
            </a>

          </div>
        </section>
        <Link href={`/reports?client=${encodeURIComponent(clientId)}`} onClick={persistSnapshotIfReady} className="nre-success-recent">Recent reports from <strong>{clientName}</strong> →</Link>
      </div>
    </div>
    <div className="pt-12">
      <WizardReportHelp clientId={clientId} reportId={reportId ?? undefined} />
    </div>
    </>
  );
}
