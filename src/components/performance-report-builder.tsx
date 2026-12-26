"use client";
import { DriveExportOptions, useDriveOptions } from "@/components/drive-export-options";
import { ReportAccess } from "@/components/report-access";
import {ReportSendPanel} from "./report-send-panel";
import Link from "next/link";
import { WIZARD_REPORT_ACTIONS } from "./report-export-styles";
import {
  PptxDownloadIcon,
  GoogleDriveIcon,
  LinkIcon,
  WhatsAppBrandIcon,
  MailIcon,
  CopyIcon,
} from "./report-upload-wizard/ui/icons";
import {
  buildClientReportWhatsAppShareUrl,
  buildClientReportMailtoShareUrl,
  buildShareReportAbsoluteUrl,
} from "./report-upload-wizard/utils";
import { PERFORMANCE_REPORT_DESIGN_VERSION } from "@/lib/performance-reports/design";
import { Ga4BrandIcon, SearchConsoleBrandIcon } from "./platform-brand-icons";
import { safePerformanceHref } from "@/lib/performance-navigation";
import { useEffect, useState } from "react";
import { PerformanceReportView } from "./performance-report-view";
import {
  defaultPerformanceSections,
  reportRange,
  type PerformanceReport,
  type PerformanceReportRequest,
} from "@/lib/performance-reports/model";
import { extractDriveFolderIdFromLink } from "@/lib/drive-link";
import { WebsiteDashboardLinks } from "./website-dashboard-links";
import { OperationProgressRing } from "./operation-progress-ring";
import { copyReportLink, useReportLinkStatus } from "./report-link-copy";
import { ReportDownloadLink } from "./report-download-link";
type Result = {
  reportId: string;
  shareToken: string | null;
  downloadUrl: string;
  slidesUrl?: string | null;
  slideCount?: number;
  designVersion?: number;
};
export function PerformanceReportBuilder({ clientId }: { clientId: string }) {
  const [data, setData] = useState<PerformanceReport | null>(null),
    [chosen, setChosen] = useState<string[]>([]),
    [result, setResult] = useState<Result | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [saving, setSaving] = useState(false),
    [folder, setFolder] = useState(""),
    [connected, setConnected] = useState(false),
    [inputBack, setInputBack] = useState<string | null>(null),
    [designNotice, setDesignNotice] = useState("");
  const options = useDriveOptions(result?.reportId);
  const linkStatus = useReportLinkStatus(result?.reportId);
  const endpoint = `/api/clients/${encodeURIComponent(clientId)}/performance-report`;
  useEffect(() => {
    const controller = new AbortController();
    const returnHref = safePerformanceHref(
      new URLSearchParams(location.search).get("back"),
    );
    fetch(`${endpoint}?${new URLSearchParams(location.search)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        setInputBack(returnHref);
        const v = await r.json();
        if (!r.ok) throw Error(v.error ?? "Report could not load.");
        setData(v.data);
        setChosen(v.result ? [] : defaultPerformanceSections(v.data));
        setResult(v.result ?? null);
        setFolder(
          v.folderId
            ? `https://drive.google.com/drive/folders/${v.folderId}`
            : "",
        );
        setConnected(v.driveConnected);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setInputBack(returnHref);
          setError(e.message);
        }
      });
    return () => controller.abort();
  }, [endpoint]);
  useEffect(() => {
    if (!result?.reportId) return;
    let active = true;
    const refreshDrive = () => {
      void fetch(
        `${endpoint}?reportId=${encodeURIComponent(result.reportId)}`,
        { cache: "no-store" },
      )
        .then(async (response) => {
          if (!response.ok) return;
          const value = await response.json();
          if (active) {
            setConnected(value.driveConnected);
            if (value.result?.slidesUrl)
              setResult((previous) =>
                previous
                  ? { ...previous, slidesUrl: value.result.slidesUrl }
                  : previous,
              );
          }
        })
        .catch(() => {});
    };
    window.addEventListener("focus", refreshDrive);
    return () => {
      active = false;
      window.removeEventListener("focus", refreshDrive);
    };
  }, [endpoint, result?.reportId]);
  const defaultBack = data?.source === "unified" ? "/reports?tab=library" : `/performance/${data?.source === "search-console" ? "search-console" : "google-analytics"}?${new URLSearchParams({ client: clientId, ...(data ? { period: "custom", start: data.current.startIso, end: data.current.endIso } : {}) })}`;
  const back = inputBack ?? defaultBack;
  async function generate() {
    if (!data || data.source === "unified" || busy) return;
    setBusy(true);
    setError("");
    try {
      const body: PerformanceReportRequest = {
        source: data.source,
        start: data.current.startIso,
        end: data.current.endIso,
        checkedAt: data.checkedAt,
        sections: chosen as PerformanceReportRequest["sections"],
        confirmQuerySharing: chosen.includes("queries"),
      };
      const r = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
        v = await r.json();
      if (!r.ok) throw Error(v.error ?? "Report could not be generated.");
      setResult(v);
      setData({
        ...data,
        sections: data.sections.filter((s) => chosen.includes(s.key)),
        trend: chosen.includes("trend") ? data.trend : undefined,
      });
      const url = new URL(location.href);
      url.searchParams.set("reportId", v.reportId);
      history.replaceState(history.state, "", url);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Report could not be generated.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function refreshDesign() {
    if (!result || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "refreshDesign",
          reportId: result.reportId,
        }),
      });
      const value = await response.json();
      if (!response.ok)
        throw Error(value.error ?? "Could not refresh report design.");
      setResult(value);
      setDesignNotice(
        "Design refreshed. Download the updated PPTX or save a new Google Slides copy. Existing Drive copies keep their original design.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not refresh report design.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function saveDrive() {
    if (!result || saving) return;
    const folderId = options.folder ? extractDriveFolderIdFromLink(folder) : "root";
    if (!folderId) {
      setError("Paste a Google Drive folder link first.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const r = await fetch(`/api/reports/${result.reportId}/save-to-drive`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ folderId, shareByLink: options.share }),
        }),
        v = await r.json();
      if (!r.ok)
        throw Error(v.message ?? v.error ?? "Could not save to Drive.");
      options.reset();
      options.recordSave(v.shareByLink === true);
      setResult({
        ...result,
        slidesUrl: v.url ?? v.webViewLink ?? v.slidesUrl,
      });
    } catch (e) {
      options.selectShare(false);
      setError(e instanceof Error ? e.message : "Could not save to Drive.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <div
      className="nre-performance-report-builder nre-report-wizard mx-auto max-w-5xl text-dash-ink"
      data-wizard-step="4"
    >
      <Link
        href={data || inputBack ? back : "/reports"}
        className="text-sm font-semibold text-dash-accent"
      >
        ← {data?.source === "unified" ? "Back to report library" : data || inputBack ? "Back to dashboard" : "Back to Report Desk"}
      </Link>
      {!data && <h1 className="mt-5 text-2xl font-bold">Website performance report</h1>}
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-dash-border bg-dash-card p-4 text-sm text-dash-error"
        >
          {error}
        </p>
      )}
      {!data && error && !inputBack && <WebsiteDashboardLinks clientId={clientId} />}
      {!data && !error && (
        <p role="status" className="mt-5">
          Preparing your report preview…
        </p>
      )}
      {data && (
        <>
          <header className="my-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-dash-accent">
              {data.title}
            </p>
            <h1 className="mt-2 text-2xl font-bold">
              {result ? data.accountName : "Review your client report"}
            </h1>
            <p className="mt-2 text-sm text-dash-ink-secondary">
              {data.accountName} · {reportRange(data.current)}{data.source !== "unified" && <> · versus {reportRange(data.previous)}</>}
            </p>
          </header>
          {result ? (
            <section className="nre-performance-report-delivery nre-wizard-generate-success overflow-hidden rounded-2xl border border-dash-border bg-dash-card">
              <div className="nre-wizard-generate-success__header flex items-start gap-4 p-6">
                <span
                  aria-hidden="true"
                  className="nre-performance-report-ready-check mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                >
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="white"
                    strokeWidth="2.5"
                  >
                    <path d="m5 12 4 4L19 6" />
                  </svg>
                </span>
                <div>
                  <p className="nre-success-eyebrow mb-2 text-xs font-semibold uppercase tracking-widest text-emerald-700">
                    {data.source === "unified" ? "Monthly overview" : "Website performance"}
                  </p>
                  <h2 className="nre-wizard-generate-success__title text-2xl font-bold">
                    Report ready
                  </h2>
                  <p className="mt-2 text-base text-dash-ink-secondary">
                    Review the report before sharing it with your client.
                  </p>
                  <p className="mt-4 text-sm">
                    {data.title} · {reportRange(data.current)}
                  </p>
                </div>
              </div>
              <div className="space-y-5 p-5 sm:p-6">
                {!result.shareToken && <p className="text-sm text-dash-ink-secondary">Private report. Create a browser link only when you are ready to share.</p>}
                <ReportAccess reportId={result.reportId} onChange={token => setResult(old => old?.reportId === result.reportId ? {...old,shareToken:token} : old)} />
                <ReportSendPanel key={result.reportId} reportId={result.reportId}/>
                <div className="grid gap-3 sm:grid-cols-2">
                  <ReportDownloadLink
                    circularProgress
                    href={result.downloadUrl}
                    className={WIZARD_REPORT_ACTIONS.primary}
                  >
                    <PptxDownloadIcon />
                    Download PPTX
                  </ReportDownloadLink>
                  {connected && !result.slidesUrl && (
                    <div className="w-full min-w-0">
                      <DriveExportOptions options={options} disabled={saving || busy} />
                      {options.folder && (
                        <label className="mb-3 block text-sm">
                          Google Drive folder link
                          <input disabled={saving} value={folder} onChange={e => setFolder(e.target.value)}
                            placeholder="Paste a Google Drive folder link"
                            className="mt-2 min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-3" />
                        </label>
                      )}
                    </div>
                  )}
                  {result.slidesUrl && options.savedShared !== undefined && (
                    <p role="status" className="text-sm">{options.savedShared ? "Anyone with the Slides link can view." : "Saved with link sharing off."}</p>
                  )}
                  {result.slidesUrl ? (
                    <a
                      className={`${WIZARD_REPORT_ACTIONS.secondary} nre-report-access-action`}
                      href={result.slidesUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <GoogleDriveIcon monochrome />
                      Open in Google Slides
                      <ReportExternalIcon />
                    </a>
                  ) : connected ? (
                    <button
                      type="button"
                      className={`${WIZARD_REPORT_ACTIONS.secondary} nre-report-access-action`}
                      disabled={saving || busy}
                      aria-busy={saving || undefined}
                      onClick={() => void saveDrive()}
                    >
                      {saving ? (
                        <OperationProgressRing label="Saving report to Drive" />
                      ) : (
                        <GoogleDriveIcon monochrome />
                      )}
                      {saving ? "Saving…" : "Save as Google Slides"}
                    </button>
                  ) : (
                    <Link
                      href={`/api/google-drive/connect?clientId=${encodeURIComponent(clientId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="nre-report-action-secondary"
                    >
                      <GoogleDriveIcon />
                      Connect Google Drive
                      <ReportExternalIcon />
                    </Link>
                  )}
                </div>
                <p className="text-xs text-dash-ink-secondary">
                  Edit your downloaded PPTX in PowerPoint or your saved Google
                  Slides copy in Slides.
                </p>
                {result.shareToken && (
                  <section className="nre-report-share space-y-4 rounded-xl border border-dash-border bg-dash-bg p-4 sm:p-5">
                    <h3 className="flex items-center gap-2 font-semibold">
                      <LinkIcon />
                      Share browser report
                    </h3>
                    <p className="text-sm text-dash-ink-secondary">
                      Anyone with this link can view and download the report.
                      {data.sections.some((s) => s.key === "queries") &&
                        " This report includes search queries."}
                    </p>
                    <PerformanceReportAddress shareToken={result.shareToken} />
                    <div className="flex flex-wrap gap-2">
                      <a
                        className={`${WIZARD_REPORT_ACTIONS.chip} nre-share-whatsapp`}
                        href={buildClientReportWhatsAppShareUrl({
                          clientName: data.accountName,
                          reportTitle: data.title,
                          reportTypeLabel: data.title,
                          platformLabel:
                            data.source === "unified" ? data.propertyName : data.source === "ga4"
                              ? "Google Analytics"
                              : "Google Search Console",
                          dateRangeLabel: reportRange(data.current),
                          reportUrl: buildShareReportAbsoluteUrl(
                            result.shareToken,
                          ),
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <WhatsAppBrandIcon />
                        WhatsApp
                      </a>
                      <a
                        className={`${WIZARD_REPORT_ACTIONS.chip} nre-share-email`}
                        href={buildClientReportMailtoShareUrl({
                          clientName: data.accountName,
                          reportTitle: data.title,
                          reportTypeLabel: data.title,
                          platformLabel:
                            data.source === "unified" ? data.propertyName : data.source === "ga4"
                              ? "Google Analytics"
                              : "Google Search Console",
                          dateRangeLabel: reportRange(data.current),
                          reportUrl: buildShareReportAbsoluteUrl(
                            result.shareToken,
                          ),
                        })}
                      >
                        <MailIcon />
                        Open email app
                      </a>
                      <button
                        type="button"
                        className={`${WIZARD_REPORT_ACTIONS.chip} nre-share-copy`}
                        aria-live="polite"
                        aria-label={linkStatus === "copied" ? "Link copied" : "Copy browser link"}
                        onClick={() => copyReportLink(result.reportId, result.shareToken!)}
                      >
                        <CopyIcon />
                        {linkStatus === "copied" ? "Link copied ✓" : "Copy browser link"}
                      </button>
                      {linkStatus === "failed" && (
                        <span role="status">Could not copy. Open the report to copy its address.</span>
                      )}
                    </div>
                  </section>
                )}
                {(result.designVersion ?? 1) <
                  PERFORMANCE_REPORT_DESIGN_VERSION && (
                  <div className="rounded-xl border border-dash-border p-4">
                    <p className="text-sm">
                      This deck uses the previous report design.
                    </p>
                    <button
                      type="button"
                      className="nre-report-action-secondary mt-3"
                      disabled={busy || saving}
                      onClick={() => void refreshDesign()}
                    >
                      {busy ? "Refreshing design…" : "Refresh report design"}
                    </button>
                    <p className="mt-2 text-xs text-dash-ink-secondary">
                      Keeps the same saved data and dates. Save a new Slides
                      copy after refreshing.
                    </p>
                  </div>
                )}
                {designNotice && (
                  <p role="status" className="text-sm text-dash-ink-secondary">
                    {designNotice}
                  </p>
                )}
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-dash-border bg-dash-card p-5">
              <h2 className="flex items-center gap-3 text-lg font-semibold">
                <span className="inline-flex">
                  {data.source === "ga4" ? (
                    <Ga4BrandIcon />
                  ) : (
                    <SearchConsoleBrandIcon />
                  )}
                </span>
                Choose report sections
              </h2>
              <p className="mt-2 text-sm text-dash-ink-secondary">
                The preview uses the data you viewed. Unavailable sections are
                omitted. Your report includes a summary and source notes.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                {[
                  ...data.sections.map((s) => ({ key: s.key, title: s.title })),
                  ...(data.trend
                    ? [{ key: "trend", title: "Daily performance" }]
                    : []),
                ].map((s) => (
                  <label
                    key={s.key}
                    className="flex items-center gap-2 rounded-xl border border-dash-border px-3 py-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      disabled={busy}
                      aria-describedby={s.key === "queries" ? "query-sharing-notice" : undefined}
                      checked={chosen.includes(s.key)}
                      onChange={(e) =>
                        setChosen(
                          e.target.checked
                            ? [...chosen, s.key]
                            : chosen.filter((k) => k !== s.key),
                        )
                      }
                    />
                    {s.title}
                  </label>
                ))}
              </div>
              <p className="mt-4 text-sm text-dash-ink-secondary">
                Your report starts private. If you share a link, anyone with it can view the selected sections and download the PowerPoint.
                {data.sections.some((s) => s.key === "queries") && (
                  <span id="query-sharing-notice">
                    {" "}Select Top search queries only if you want to include the search terms in both copies.
                  </span>
                )}
              </p>
              <button
                className="nre-report-action-primary mt-5"
                disabled={busy || !chosen.length}
                onClick={() => void generate()}
              >
                {busy && <OperationProgressRing label="Generating report" />}
                {busy ? "Generating report…" : "Generate report →"}
              </button>
              <p className="mt-2 text-xs text-dash-ink-secondary">
                Creates a PPTX and a browser report. You can then save a Google
                Slides copy.
              </p>
            </section>
          )}
          {!result && (
            <div className="mt-6 overflow-hidden rounded-2xl border border-dash-border">
              <PerformanceReportView
                embedded
                data={{
                  ...data,
                  sections: data.sections.filter((s) => chosen.includes(s.key)),
                  trend: chosen.includes("trend") ? data.trend : undefined,
                }}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function PerformanceReportAddress({ shareToken }: { shareToken: string }) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex min-w-0 items-center rounded-lg border border-dash-border bg-dash-card px-3 py-3 font-mono text-xs text-dash-accent">
        <span className="min-w-0 break-all">
          {buildShareReportAbsoluteUrl(shareToken).replace(/^https?:\/\//, "")}
        </span>
      </div>
      <a
        className="nre-report-action-primary"
        href={`/r/${encodeURIComponent(shareToken)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        View browser report
        <ReportExternalIcon />
      </a>
    </div>
  );
}

function ReportExternalIcon() {
  return (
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
  );
}
