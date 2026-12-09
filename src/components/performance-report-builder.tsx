"use client";
import Link from "next/link";
import { safePerformanceHref } from "@/lib/performance-navigation";
import { useEffect, useState } from "react";
import { PerformanceReportView } from "./performance-report-view";
import {
  reportRange,
  type PerformanceReport,
  type PerformanceReportRequest,
} from "@/lib/performance-reports/model";
import { extractDriveFolderIdFromLink } from "@/lib/drive-link";
import { OperationProgressRing } from "./operation-progress-ring";
import { ReportDownloadLink } from "./report-download-link";
type Result = {
  reportId: string;
  shareToken: string | null;
  downloadUrl: string;
  slidesUrl?: string | null;
  slideCount?: number;
};
export function PerformanceReportBuilder({ clientId }: { clientId: string }) {
  const [data, setData] = useState<PerformanceReport | null>(null),
    [chosen, setChosen] = useState<string[]>([]),
    [result, setResult] = useState<Result | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [saving, setSaving] = useState(false),
    [copied, setCopied] = useState(false),
    [folder, setFolder] = useState(""),
    [connected, setConnected] = useState(false),
    [inputBack, setInputBack] = useState<string | null>(null);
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
        setChosen([
          ...v.data.sections.map((s: { key: string }) => s.key),
          ...(v.data.trend ? ["trend"] : []),
        ]);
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
  const defaultBack = `/performance/${data?.source === "search-console" ? "search-console" : "google-analytics"}?${new URLSearchParams({ client: clientId, ...(data ? { period: "custom", start: data.current.startIso, end: data.current.endIso } : {}) })}`;
  const back = inputBack ?? defaultBack;
  async function generate() {
    if (!data || busy) return;
    setBusy(true);
    setError("");
    try {
      const body: PerformanceReportRequest = {
        source: data.source,
        start: data.current.startIso,
        end: data.current.endIso,
        checkedAt: data.checkedAt,
        sections: chosen as PerformanceReportRequest["sections"],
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
  async function saveDrive() {
    if (!result || saving) return;
    const folderId = extractDriveFolderIdFromLink(folder);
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
          body: JSON.stringify({ folderId }),
        }),
        v = await r.json();
      if (!r.ok)
        throw Error(v.message ?? v.error ?? "Could not save to Drive.");
      setResult({
        ...result,
        slidesUrl: v.url ?? v.webViewLink ?? v.slidesUrl,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save to Drive.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="nre-performance-report-builder mx-auto max-w-5xl text-dash-ink">
      <Link
        href={data || inputBack ? back : "/reports"}
        className="text-sm font-semibold text-dash-accent"
      >
        ← {data || inputBack ? "Back to dashboard" : "Back to Reports"}
      </Link>
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-dash-border bg-dash-card p-4 text-sm text-dash-error"
        >
          {error}
        </p>
      )}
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
              {result ? "Report ready" : "Review your client report"}
            </h1>
            <p className="mt-2 text-sm text-dash-ink-secondary">
              {data.accountName} · {reportRange(data.current)} · versus{" "}
              {reportRange(data.previous)}
            </p>
          </header>
          {result ? (
            <section className="nre-performance-report-delivery rounded-2xl border border-dash-border bg-dash-card p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="nre-performance-report-ready-check flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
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
                  <h2 className="text-xl font-bold">
                    One less task. One client-ready report.
                  </h2>
                  <p className="mt-1 text-sm">
                    Download, open in Google Slides, or share the browser
                    report.
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                <ReportDownloadLink
                  href={result.downloadUrl}
                  className="nre-report-action-primary"
                >
                  Download PPTX
                </ReportDownloadLink>
                {result.shareToken && (
                  <a
                    className="nre-report-action-secondary"
                    href={`/r/${result.shareToken}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View browser report <ReportExternalIcon />
                  </a>
                )}
                {result.shareToken && (
                  <button
                    type="button"
                    className="nre-report-action-secondary"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          `${location.origin}/r/${result.shareToken}`,
                        );
                        setCopied(true);
                      } catch {
                        setError("Could not copy the browser link.");
                      }
                    }}
                  >
                    {copied ? "Link copied ✓" : "Copy browser link"}
                  </button>
                )}
              </div>
              <div className="mt-5 border-t border-dash-border pt-4">
                <h3 className="font-semibold">Google Slides</h3>
                {result.slidesUrl ? (
                  <a
                    className="nre-report-action-primary mt-3"
                    href={result.slidesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open in Google Slides <ReportExternalIcon />
                  </a>
                ) : connected ? (
                  <>
                    <label className="mt-3 block text-sm">
                      Save to Google Drive folder
                      <input
                        value={folder}
                        onChange={(e) => setFolder(e.target.value)}
                        placeholder="Paste a Google Drive folder link"
                        className="mt-2 min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-3"
                      />
                    </label>
                    <button
                      className="nre-report-action-primary mt-3"
                      disabled={saving}
                      onClick={() => void saveDrive()}
                    >
                      {saving && (
                        <OperationProgressRing label="Saving report to Drive" />
                      )}
                      {saving ? "Saving…" : "Save as Google Slides"}
                    </button>
                  </>
                ) : (
                  <Link
                    className="nre-report-action-secondary mt-3"
                    href={`/api/google-drive/connect?clientId=${encodeURIComponent(clientId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Connect Google Drive <ReportExternalIcon />
                  </Link>
                )}
              </div>
              <Link
                className="mt-5 inline-block text-sm font-semibold text-dash-accent"
                href={`/reports?client=${encodeURIComponent(clientId)}`}
              >
                Reports from {data.accountName} →
              </Link>
            </section>
          ) : (
            <section className="rounded-2xl border border-dash-border bg-dash-card p-5">
              <h2 className="font-semibold">Choose report sections</h2>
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
          <div className="mt-6 overflow-hidden rounded-2xl border border-dash-border">
            <PerformanceReportView
              embedded
              data={
                result
                  ? data
                  : {
                      ...data,
                      sections: data.sections.filter((s) =>
                        chosen.includes(s.key),
                      ),
                      trend: chosen.includes("trend") ? data.trend : undefined,
                    }
              }
            />
          </div>
        </>
      )}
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
