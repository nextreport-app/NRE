"use client";
import { WizardDatePicker } from "./report-upload-wizard/ui/wizard-date-picker";
import { ClientCardActions } from "./client-card-actions";
import { formatClientCalendarRange, formatStoredDateText } from "@/lib/client-date-format";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import type { WebsiteClientKindSetting, WebsiteDatePreset, WebsiteGeoDimension, WebsiteReportConfig } from "@/lib/nre/website-report-config";
import {
  DEFAULT_WEBSITE_REPORT_CONFIG,
  countSelectedBreakdowns,
  estimateWebsiteSlideCount,
  MAX_WEBSITE_BREAKDOWN_SLIDES,
  websiteConfigToQueryString,
} from "@/lib/nre/website-report-data";
import type { WebsiteReportData } from "@/lib/nre/website-report-data";
import { useToast } from "@/components/toast";
import { PlatformBetaNotice } from "@/components/platform-beta-badge";
import { UploadDropzone } from "@/components/report-upload-wizard/ui/upload-dropzone";
import { WizardStickyFooter } from "@/components/report-upload-wizard/ui/wizard-sticky-footer";
import { buildShareReportUrl } from "@/components/report-upload-wizard/utils";

import type { WebsiteDataSource } from "@/lib/nre/website-report-resolve";

function WebsiteWizardStepLabel({ step, title }: { step: number; title: string }) {
  return (
    <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-dash-accent">
      Step {step} · {title}
    </p>
  );
}

type PreviewStatus = "idle" | "loading" | "error" | "ready";
type GenerateStatus = "idle" | "loading" | "done" | "error";
type AnalyzeStatus = "idle" | "loading" | "error" | "ready";

const DATE_PRESETS: Array<{ value: WebsiteDatePreset; label: string; description: string }> = [
  { value: "month_to_date", label: "Month to date", description: "Current calendar month through yesterday" },
  { value: "last_30_days", label: "Last 30 days", description: "Rolling 30-day window ending yesterday" },
  { value: "last_7_days", label: "Last 7 days", description: "Rolling 7-day window ending yesterday" },
  { value: "custom", label: "Custom range", description: "Pick your own start and end dates" },
];

const CLIENT_KIND_OPTIONS: Array<{ value: WebsiteClientKindSetting; label: string; description: string }> = [
  { value: "auto", label: "Auto-detect", description: "Infer from revenue, conversions, or content signals in GA4" },
  { value: "lead_gen", label: "Lead generation", description: "Form submissions and conversions are primary" },
  { value: "ecommerce", label: "Ecommerce", description: "Revenue, transactions, and AOV are primary" },
  { value: "hybrid", label: "Ecommerce & leads", description: "Both revenue/transactions and key-event conversions" },
  { value: "content", label: "Content / media", description: "Page views and engagement time are primary" },
  { value: "saas", label: "SaaS / app", description: "Sign-ups, trials, and product engagement are primary" },
];

const GEO_DIMENSIONS: Array<{ value: WebsiteGeoDimension; label: string }> = [
  { value: "city", label: "Top cities" },
  { value: "region", label: "States / regions" },
  { value: "country", label: "Countries" },
];

type BreakdownKey = keyof WebsiteReportConfig["breakdowns"];

const BREAKDOWN_OPTIONS: Array<{
  key: BreakdownKey;
  label: string;
  description: string;
  recommended?: boolean;
  warning?: string;
  geoSelector?: boolean;
}> = [
  {
    key: "device",
    label: "Device category",
    description: "Mobile, desktop, and tablet sessions with engagement and conversions.",
    recommended: true,
  },
  {
    key: "channels",
    label: "Traffic sources (channel groups)",
    description: "Organic, paid, direct, social, referral, and other default channel groups.",
    recommended: true,
  },
  {
    key: "geo",
    label: "Geographic breakdown",
    description: "Top locations by sessions with share of total and conversion rate.",
    recommended: true,
    geoSelector: true,
  },
  {
    key: "campaigns",
    label: "Campaigns (UTM)",
    description: "Sessions and conversions per session campaign name from GA4.",
  },
  {
    key: "sources",
    label: "Source / medium",
    description: "Granular traffic sources — google/organic, facebook/cpc, etc.",
  },
  {
    key: "demographics",
    label: "Age & gender",
    description: "Audience age brackets and gender split.",
    warning: "Requires Google Signals enabled in GA4. Small sites often show mostly Unknown.",
  },
  {
    key: "operatingSystem",
    label: "Operating system",
    description: "Android, iOS, Windows, macOS, and other OS splits.",
  },
  {
    key: "browser",
    label: "Browser",
    description: "Chrome, Safari, Firefox, Edge, and other browser splits.",
  },
  {
    key: "topPages",
    label: "Top landing pages",
    description: "Top 10 landing pages by sessions and engagement rate.",
    recommended: true,
  },
  {
    key: "newVsReturning",
    label: "New vs returning visitors",
    description: "Audience health — first-time vs returning session split.",
  },
  {
    key: "dayOfWeek",
    label: "Day of week",
    description: "Which days drive the most sessions and conversions.",
  },
  {
    key: "hourOfDay",
    label: "Hour of day",
    description: "Peak traffic hours — useful for ad scheduling and support staffing.",
  },
  {
    key: "conversionEvents",
    label: "Conversion events",
    description: "Individual GA4 events (form_submit, purchase, sign_up, etc.) with counts.",
  },
];

/**
 * Full Website Traffic (GA4) wizard — date range, website type, breakdowns, preview, generate.
 */
export function WebsiteReportWizard({
  clientId,
  clientName,
  clientCurrency,
  hasGa4Property,
  ga4Connected,
  embedded = false,
}: {
  clientId: string;
  clientName: string;
  clientCurrency?: string;
  hasGa4Property: boolean;
  ga4Connected: boolean;
  /** When true, hides back link and cross-wizard info — used from the main report wizard. */
  embedded?: boolean;
}) {
  const { showToast } = useToast();
  const [dataSource, setDataSource] = useState<WebsiteDataSource>(ga4Connected && hasGa4Property ? "api" : "csv");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [analyzeStatus, setAnalyzeStatus] = useState<AnalyzeStatus>("idle");
  const [analyzeMessage, setAnalyzeMessage] = useState<string | null>(null);
  const [config, setConfig] = useState<WebsiteReportConfig>(DEFAULT_WEBSITE_REPORT_CONFIG);
  const [previewStatus, setPreviewStatus] = useState<PreviewStatus>("idle");
  const [generateStatus, setGenerateStatus] = useState<GenerateStatus>("idle");
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [preview, setPreview] = useState<WebsiteReportData | null>(null);
  const [slideCount, setSlideCount] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [clientTasksOpen, setClientTasksOpen] = useState(false);
  const previewRequest = useRef<AbortController | null>(null);

  const selectedBreakdownCount = countSelectedBreakdowns(config.breakdowns);
  const tooManyBreakdowns = selectedBreakdownCount > MAX_WEBSITE_BREAKDOWN_SLIDES;

  const estimatedSlides = useMemo(
    () =>
      estimateWebsiteSlideCount(config.breakdowns, {
        hasConversionSlide: true,
        hasTopPagesData: config.breakdowns.topPages,
      }),
    [config.breakdowns],
  );

  const canUseApi = ga4Connected && hasGa4Property;
  const canPreview =
    !tooManyBreakdowns &&
    selectedBreakdownCount > 0 &&
    (dataSource === "csv" ? csvFile !== null && analyzeStatus === "ready" : canUseApi);

  const fetchPreview = useCallback(async () => {
    if (!canPreview) return;
    previewRequest.current?.abort();
    const controller = new AbortController();
    previewRequest.current = controller;
    setPreviewStatus("loading");
    setPreviewError(null);
    try {
      if (dataSource === "csv" && csvFile) {
        const form = new FormData();
        form.append("ga4Csv", csvFile);
        form.append("config", JSON.stringify(config));
        const res = await fetchWithTimeout(`/api/clients/${clientId}/website-report/preview`, { method: "POST", body: form, signal: controller.signal });
        const json = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) throw new Error(json.error ?? "Preview failed");
        setPreview(json.data as WebsiteReportData);
        setSlideCount(json.slideCount ?? 0);
      } else {
        const res = await fetchWithTimeout(`/api/clients/${clientId}/website-report/preview${websiteConfigToQueryString(config)}`, { signal: controller.signal });
        const json = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) throw new Error(json.error ?? "Preview failed");
        setPreview(json.data as WebsiteReportData);
        setSlideCount(json.slideCount ?? 0);
      }
      setPreviewStatus("ready");
    } catch (err) {
      if (controller.signal.aborted) return;
      setPreviewStatus("error");
      setPreviewError(requestErrorMessage(err, "Could not load this preview. Please try again."));
      setPreview(null);
    } finally {
      if (previewRequest.current === controller) previewRequest.current = null;
    }
  }, [clientId, config, canPreview, dataSource, csvFile]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (canPreview) void fetchPreview();
      else {
        setPreviewStatus("idle");
        setPreview(null);
      }
    });
    return () => {
      active = false;
      previewRequest.current?.abort();
    };
  }, [canPreview, fetchPreview]);

  async function analyzeCsv(file: File) {
    setAnalyzeStatus("loading");
    setAnalyzeMessage(null);
    setCsvFile(file);
    resetGenerateState();
    try {
      const form = new FormData();
      form.append("ga4Csv", file);
      const res = await fetch(`/api/clients/${clientId}/website-report/analyze`, { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok || !json.valid) {
        throw new Error(json.errors?.[0]?.message ?? json.error ?? "CSV validation failed");
      }
      const dims = (json.detectedDimensions as string[]) ?? [];
      setAnalyzeMessage(
        `CSV OK — ${json.rowCount} rows${dims.length ? `, dimensions: ${dims.join(", ")}` : ""}${
          json.dateBounds ? `, dates ${clientCurrency ? formatClientCalendarRange(json.dateBounds.startIso, json.dateBounds.endIso, clientCurrency) : `${json.dateBounds.startIso} – ${json.dateBounds.endIso}`}` : ""
        }`,
      );
      if (json.dateBounds && config.datePreset === "custom") {
        setConfig((prev) => ({
          ...prev,
          startIso: json.dateBounds.startIso,
          endIso: json.dateBounds.endIso,
        }));
      }
      setAnalyzeStatus("ready");
    } catch (err) {
      setAnalyzeStatus("error");
      setAnalyzeMessage(err instanceof Error ? err.message : "CSV analysis failed");
      setCsvFile(null);
    }
  }

  function resetGenerateState() {
    setGenerateStatus("idle");
    setDownloadUrl(null);
    setShareToken(null);
    setReportId(null);
  }

  function toggleBreakdown(key: BreakdownKey) {
    if (key === "geoDimension") return;
    setConfig((prev) => ({
      ...prev,
      breakdowns: { ...prev.breakdowns, [key]: !prev.breakdowns[key] },
    }));
    resetGenerateState();
  }

  function setGeoDimension(dimension: WebsiteGeoDimension) {
    setConfig((prev) => ({
      ...prev,
      breakdowns: { ...prev.breakdowns, geoDimension: dimension, geo: true },
    }));
    resetGenerateState();
  }

  async function handleGenerate() {
    if (!canPreview) return;
    setGenerateStatus("loading");
    setGenerateError(null);
    setDownloadUrl(null);
    setShareToken(null);
    try {
      let res: Response;
      if (dataSource === "csv" && csvFile) {
        const form = new FormData();
        form.append("ga4Csv", csvFile);
        form.append("config", JSON.stringify(config));
        form.append("dataSource", "csv");
        res = await fetch(`/api/clients/${clientId}/website-report`, { method: "POST", body: form });
      } else {
        res = await fetch(`/api/clients/${clientId}/website-report`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...config, dataSource: "api" }),
        });
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Generation failed");
      setDownloadUrl(json.downloadUrl ?? null);
      setShareToken(json.shareToken ?? null);
      setReportId(json.reportId ?? null);
      setGenerateStatus("done");
      showToast("Website Traffic report ready");
    } catch (err) {
      setGenerateStatus("error");
      setGenerateError(err instanceof Error ? err.message : "Generation failed");
    }
  }

  if (dataSource === "api" && !ga4Connected) {
    return (
      <div className="rounded-lg border border-dash-border bg-dash-card p-6">
        <h2 className="text-[16px] font-semibold text-dash-ink">Website Traffic Report</h2>
        <p className="mt-2 text-[14px] text-dash-ink-secondary">
          Connect Google Analytics 4 in Account Settings to generate website performance reports for {clientName}.
        </p>
        <Link
          href={`/clients/${clientId}#website-analytics`}
          className="mt-4 inline-flex rounded-md bg-dash-accent px-4 py-2 text-[14px] font-semibold text-dash-ink hover:bg-dash-accent-hover"
        >
          Connect Google Analytics
        </Link>
        <button
          type="button"
          onClick={() => setDataSource("csv")}
          className="mt-3 block text-[14px] text-dash-accent underline"
        >
          Or upload a GA4 CSV export instead
        </button>
      </div>
    );
  }

  if (dataSource === "api" && !hasGa4Property) {
    return (
      <div className="rounded-lg border border-dash-border bg-dash-card p-6">
        <h2 className="text-[16px] font-semibold text-dash-ink">Website Traffic Report</h2>
        <p className="mt-2 text-[14px] text-dash-ink-secondary">
          Link a GA4 property to {clientName} before generating a Website Traffic report.
        </p>
        <Link
          href={`/clients/${clientId}#website-analytics`}
          className="mt-4 inline-flex rounded-md bg-dash-accent px-4 py-2 text-[14px] font-semibold text-dash-ink hover:bg-dash-accent-hover"
        >
          Link GA4 property
        </Link>
        <button
          type="button"
          onClick={() => setDataSource("csv")}
          className="mt-3 block text-[14px] text-dash-accent underline"
        >
          Or upload a GA4 CSV export instead
        </button>
      </div>
    );
  }

  const showGenerateFooter = generateStatus === "idle" || generateStatus === "loading" || generateStatus === "error";

  return (
    <div className={`space-y-6 ${showGenerateFooter ? "pb-28 md:pb-0" : ""}`}>
      {!embedded ? (
        <div>
          <Link href={`/clients/${clientId}`} className="text-[14px] text-dash-ink-secondary hover:text-dash-ink">
            ← Back to {clientName}
          </Link>
          <h1 className="mt-2 text-[20px] font-bold text-dash-ink">Website Traffic Report</h1>
          <p className="mt-1 text-[15px] text-dash-ink-secondary">Pick dates, website type, and breakdown slides.</p>
        </div>
      ) : null}

      {!embedded ? (
        <div className="rounded-lg border border-[#4285f4]/30 bg-dash-card px-4 py-3.5">
          <p className="text-[14px] font-semibold text-dash-ink">Website traffic — different from ad reports</p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-dash-ink-secondary">
            GA4 sessions, channels, and landing pages. Ad campaign reports use the ad wizard.
          </p>
        </div>
      ) : null}

      <PlatformBetaNotice platform="GA4" />

      {/* Data source */}
      <div className="rounded-lg border border-dash-border bg-dash-card p-5">
        <WebsiteWizardStepLabel step={1} title="Data" />
        <h2 className="text-[16px] font-semibold text-dash-ink">Data source</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={!canUseApi}
            onClick={() => {
              setDataSource("api");
              resetGenerateState();
            }}
            className={`rounded-md px-4 py-2 text-[14px] font-semibold ${
              dataSource === "api"
                ? "bg-dash-accent text-dash-ink"
                : "border border-dash-border bg-dash-bg text-dash-ink-secondary hover:text-dash-ink disabled:opacity-40"
            }`}
          >
            Sync from GA4 API
          </button>
          <button
            type="button"
            onClick={() => {
              setDataSource("csv");
              resetGenerateState();
            }}
            className={`rounded-md px-4 py-2 text-[14px] font-semibold ${
              dataSource === "csv"
                ? "bg-dash-accent text-dash-ink"
                : "border border-dash-border bg-dash-bg text-dash-ink-secondary hover:text-dash-ink"
            }`}
          >
            Upload GA4 CSV
          </button>
        </div>
        {dataSource === "csv" ? (
          <div className="mt-4 space-y-2">
            <p className="text-[14px] text-dash-ink-secondary">Export from GA4 with Sessions and your chosen breakdown dimensions.</p>
            <UploadDropzone
              file={csvFile}
              onFileSelected={(file) => {
                if (file) void analyzeCsv(file);
              }}
            />
            {analyzeStatus === "loading" ? (
              <p className="text-[14px] text-dash-ink-secondary">Analyzing CSV…</p>
            ) : analyzeMessage ? (
              <p className={`text-[14px] ${analyzeStatus === "error" ? "text-red-300" : "text-dash-accent"}`}>
                {analyzeMessage}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 text-[14px] text-dash-ink-secondary">Pulls live data from the GA4 property linked to this client.</p>
        )}
      </div>

      {/* Configure */}
      <div className="rounded-lg border border-dash-border bg-dash-card p-5">
        <WebsiteWizardStepLabel step={2} title="Configure" />
        <h2 className="text-[16px] font-semibold text-dash-ink">Report period</h2>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {DATE_PRESETS.map((preset) => (
            <label
              key={preset.value}
              className={`flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 ${
                config.datePreset === preset.value
                  ? "border-dash-accent bg-dash-accent/10"
                  : "border-dash-border bg-dash-bg hover:border-dash-accent/40"
              }`}
            >
              <input
                type="radio"
                name="datePreset"
                checked={config.datePreset === preset.value}
                onChange={() => {
                  setConfig((prev) => ({ ...prev, datePreset: preset.value }));
                  resetGenerateState();
                }}
                className="mt-1 accent-dash-accent"
              />
              <span>
                <span className="text-[14px] font-medium text-dash-ink">{preset.label}</span>
                <span className="mt-0.5 block text-[14px] text-dash-ink-secondary">{preset.description}</span>
              </span>
            </label>
          ))}
        </div>
        {config.datePreset === "custom" ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <WizardDatePicker label="Start" currency={clientCurrency} value={config.startIso ?? ""} onChange={startIso => { setConfig(prev => ({ ...prev, startIso })); resetGenerateState(); }} />
            <WizardDatePicker label="End" currency={clientCurrency} value={config.endIso ?? ""} onChange={endIso => { setConfig(prev => ({ ...prev, endIso })); resetGenerateState(); }} />
          </div>
        ) : null}
        <label className="mt-4 flex cursor-pointer items-center gap-2 text-[14px] text-dash-ink">
          <input
            type="checkbox"
            checked={config.comparePreviousPeriod}
            onChange={(e) => {
              setConfig((prev) => ({ ...prev, comparePreviousPeriod: e.target.checked }));
              resetGenerateState();
            }}
            className="h-4 w-4 accent-dash-accent"
          />
          Compare to previous period (same length, immediately before)
        </label>
      </div>

      {/* Website type */}
      <div className="rounded-lg border border-dash-border bg-dash-card p-5">
        <h2 className="text-[16px] font-semibold text-dash-ink">Website type</h2>
        <p className="mt-1 text-[14px] text-dash-ink-secondary">
          Controls which metrics appear on the conversions slide. Auto-detect works for most clients.
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {CLIENT_KIND_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className={`flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 ${
                config.clientKind === opt.value
                  ? "border-dash-accent bg-dash-accent/10"
                  : "border-dash-border bg-dash-bg hover:border-dash-accent/40"
              }`}
            >
              <input
                type="radio"
                name="clientKind"
                checked={config.clientKind === opt.value}
                onChange={() => {
                  setConfig((prev) => ({ ...prev, clientKind: opt.value }));
                  resetGenerateState();
                }}
                className="mt-1 accent-dash-accent"
              />
              <span>
                <span className="text-[14px] font-medium text-dash-ink">{opt.label}</span>
                <span className="mt-0.5 block text-[14px] text-dash-ink-secondary">{opt.description}</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      {/* Breakdowns */}
      <div className="rounded-lg border border-dash-border bg-dash-card p-5">
        <h2 className="text-[16px] font-semibold text-dash-ink">Breakdown slides</h2>
        <p className="mt-1 text-[14px] text-dash-ink-secondary">
          Estimated deck: <span className="font-medium text-dash-ink">{estimatedSlides} slides</span> (cover + overview +
          conversions + selected breakdowns). Max {MAX_WEBSITE_BREAKDOWN_SLIDES} breakdown slides.
        </p>
        <div className="mt-4 space-y-3">
          {BREAKDOWN_OPTIONS.map((opt) => (
            <div key={opt.key}>
              <label className="flex cursor-pointer items-start gap-3 rounded-md border border-dash-border bg-dash-bg px-4 py-3 hover:border-dash-accent/40">
                <input
                  type="checkbox"
                  checked={Boolean(config.breakdowns[opt.key])}
                  onChange={() => toggleBreakdown(opt.key)}
                  className="mt-1 h-4 w-4 rounded border-dash-border accent-dash-accent"
                />
                <span>
                  <span className="text-[14px] font-medium text-dash-ink">
                    {opt.label}
                    {opt.recommended ? (
                      <span className="ml-2 text-[14px] font-normal uppercase tracking-wide text-dash-accent">
                        Recommended
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-[14px] text-dash-ink-secondary">{opt.description}</span>
                  {opt.warning ? <span className="mt-1 block text-[14px] text-amber-400">{opt.warning}</span> : null}
                </span>
              </label>
              {opt.geoSelector && config.breakdowns.geo ? (
                <div className="ml-10 mt-2 flex flex-wrap gap-2">
                  {GEO_DIMENSIONS.map((g) => (
                    <button
                      key={g.value}
                      type="button"
                      onClick={() => setGeoDimension(g.value)}
                      className={`rounded-full px-3 py-1 text-[14px] font-medium ${
                        config.breakdowns.geoDimension === g.value
                          ? "bg-dash-accent text-dash-ink"
                          : "border border-dash-border bg-dash-card text-dash-ink-secondary hover:text-dash-ink"
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        {selectedBreakdownCount === 0 ? (
          <p className="mt-3 text-[14px] text-amber-400">Select at least one breakdown to generate a report.</p>
        ) : null}
        {tooManyBreakdowns ? (
          <p className="mt-3 text-[14px] text-red-300">
            Maximum {MAX_WEBSITE_BREAKDOWN_SLIDES} breakdown slides. Deselect{" "}
            {selectedBreakdownCount - MAX_WEBSITE_BREAKDOWN_SLIDES} to continue.
          </p>
        ) : null}
      </div>

      {/* Preview & Generate */}
      <div className="rounded-lg border border-dash-border bg-dash-card p-5">
        <WebsiteWizardStepLabel step={3} title="Preview & Generate" />
        <h2 className="text-[16px] font-semibold text-dash-ink">Preview</h2>
        {tooManyBreakdowns || selectedBreakdownCount === 0 || (dataSource === "csv" && analyzeStatus !== "ready") ? (
          <p className="mt-3 text-[14px] text-dash-ink-secondary">Complete the steps above to load a preview.</p>
        ) : previewStatus === "loading" ? (
          <p className="mt-3 text-[14px] text-dash-ink-secondary">Loading GA4 data…</p>
        ) : previewError ? (
          <div className="mt-3 space-y-2">
            <p className="text-[14px] text-red-300">{previewError}</p>
            <button
              type="button"
              onClick={() => void fetchPreview()}
              className="text-[14px] text-dash-accent underline"
            >
              Retry preview
            </button>
          </div>
        ) : preview ? (
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-[14px] uppercase tracking-wide text-dash-ink-secondary">Property</p>
                <p className="text-[14px] font-medium text-dash-ink">{preview.propertyName}</p>
              </div>
              <div>
                <p className="text-[14px] uppercase tracking-wide text-dash-ink-secondary">Date range</p>
                <p className="text-[14px] font-medium text-dash-ink">{formatStoredDateText(preview.dateRangeLabel, clientCurrency)}</p>
                {preview.comparisonRangeLabel ? (
                  <p className="text-[14px] text-dash-ink-muted">vs {formatStoredDateText(preview.comparisonRangeLabel, clientCurrency)}</p>
                ) : null}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {preview.overviewMetrics.slice(0, 4).map((m) => (
                <div key={m.key} className="rounded-md border border-dash-border bg-dash-bg px-3 py-2">
                  <p className="text-[14px] uppercase text-dash-ink-secondary">{m.label}</p>
                  <p className="text-[15px] font-semibold text-dash-ink">{m.value}</p>
                  {m.changeLabel ? <p className="text-[14px] text-dash-accent">{m.changeLabel}</p> : null}
                </div>
              ))}
            </div>
            <p className="text-[14px] text-dash-ink-secondary">
              Deck includes {slideCount} slides · website type: {preview.clientKind.replace("_", " ")}
            </p>
            <p className="text-[14px] text-dash-ink-muted">{preview.attributionNote}</p>
          </div>
        ) : null}
      </div>

      <div className="rounded-lg border border-dash-border bg-dash-card p-5">
        <h2 className="text-[16px] font-semibold text-dash-ink">Generate</h2>
        <p className="mt-2 text-[14px] text-dash-ink-secondary">
          Creates a branded PowerPoint (.pptx) and a browser share link. Review and publish from the same flow as ad
          reports.
        </p>
        {generateError ? <p className="mt-3 text-[14px] text-red-300">{generateError}</p> : null}
        {generateStatus === "done" && downloadUrl ? (
          <div className="mt-4 space-y-4">
            <p className="text-[16px] font-semibold text-emerald-400">Report ready</p>
            {shareToken && reportId ? (
              <p className="text-[14px] leading-relaxed text-dash-ink-secondary">
                PPT and the live link are ready.{" "}
                <Link
                  href={`/clients/${clientId}/reports/${reportId}/copy?from=generate`}
                  className="font-medium text-dash-accent hover:underline"
                >
                  Review slides and edit
                </Link>{" "}
                before sharing.
              </p>
            ) : null}
            {shareToken ? (
              <div className="flex items-center gap-2 rounded-lg border border-dash-border bg-dash-sidebar px-3 py-2.5">
                <span className="min-w-0 flex-1 truncate font-mono text-[14px] text-[#94a3b8]">
                  {buildShareReportUrl(shareToken)}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <a
                    href={`https://${buildShareReportUrl(shareToken)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md px-2.5 py-1 text-[14px] font-medium text-dash-accent hover:bg-dash-border"
                  >
                    View
                  </a>
                  <span className="text-[12px] text-dash-border" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(`https://${buildShareReportUrl(shareToken)}`);
                    }}
                    className="rounded-md px-2.5 py-1 text-[14px] font-medium text-dash-accent hover:bg-dash-border"
                  >
                    Copy
                  </button>
                </div>
              </div>
            ) : null}
            <a
              href={downloadUrl}
              className="inline-flex w-full items-center justify-center rounded-lg border border-[#f5b45a]/30 bg-[#f5b45a]/10 px-4 py-3 text-[14px] font-medium text-[#f0c27a] transition-colors hover:border-[#f5b45a]/50 hover:bg-[#f5b45a]/15"
            >
              Download PPTX
            </a>
            <button
              type="button"
              onClick={() => { setClientTasksOpen(false); resetGenerateState(); }}
              className="w-full text-center text-[14px] font-medium text-dash-accent hover:underline"
            >
              Generate another website report
            </button>
            <ClientCardActions
              performancePath="/performance/google-analytics"
              clientId={clientId}
              clientName={clientName}
              scheduling={false}
              open={clientTasksOpen}
              onToggle={() => setClientTasksOpen(value => !value)}
              onClose={() => setClientTasksOpen(false)}
              openInNewTab
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={previewStatus !== "ready" || generateStatus === "loading" || !canPreview}
            className="mt-4 hidden h-12 w-full rounded-md bg-dash-accent text-[15px] font-semibold text-dash-ink hover:bg-dash-accent-hover disabled:opacity-40 md:inline-flex md:w-auto md:px-8"
          >
            {generateStatus === "loading" ? "Generating…" : "Generate Website Traffic Report"}
          </button>
        )}
      </div>

      {showGenerateFooter ? (
        <WizardStickyFooter
          stepLabel={
            generateStatus === "loading"
              ? "Generating website report…"
              : generateStatus === "error"
                ? "Try again"
                : "Website report"
          }
          showBack={false}
          primaryLabel={generateStatus === "loading" ? "Generating…" : generateStatus === "error" ? "Try again" : "Generate Report"}
          onPrimary={() => void handleGenerate()}
          primaryDisabled={previewStatus !== "ready" || generateStatus === "loading" || !canPreview}
          primaryLoading={generateStatus === "loading"}
        />
      ) : null}
    </div>
  );
}
