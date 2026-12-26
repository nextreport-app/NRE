"use client";

import type {MetaContentPage} from "@/lib/nre/meta-report-content/types";

import { useEffect, useMemo, useState } from "react";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import Link from "next/link";
import { buildShareReportAbsoluteUrl } from "@/lib/report-share-url";
import { useToast } from "@/components/toast";
import { ShareReportView } from "@/components/share-report-view";
import type { ShareReportData, ShareVisibility, ShareChartData } from "@/lib/nre/share-report";
import type { TableRowData } from "@/lib/nre/report-data";
import { adSetVisibilityKey, defaultShareVisibility } from "@/lib/nre/share-report";
import { countVisibleSlides } from "@/lib/nre/share-visibility";
import { updateGenerateSnapshotAfterPublish } from "@/lib/nre/wizard-generate-snapshot";

interface CopySlide {
  campaignName: string;
  adSetName?: string;
  aiSummary: string;
  aiInsights: string;
  metrics: { key: string; label: string; value: string }[];
}

interface CoverEdit {
  accountName: string;
  dateRange: string;
  healthBadge: string;
}

interface CombinedTotalEdit {
  periodRow: TableRowData;
  mtdRow: TableRowData;
}

function cloneCombinedTotalEdit(share: ShareReportData): CombinedTotalEdit {
  return {
    periodRow: JSON.parse(JSON.stringify(share.periodRow)) as TableRowData,
    mtdRow: JSON.parse(JSON.stringify(share.mtdRow)) as TableRowData,
  };
}

function tableRowForPublish(row: TableRowData) {
  return {
    monthLabel: row.monthLabel,
    spend: row.spend,
    reach: row.reach,
    impressions: row.impressions,
    ctr: row.ctr,
    cpc: row.cpc,
    resultColumns: row.resultColumns.map((c) => ({
      label: c.label,
      costLabel: c.costLabel,
      value: c.value,
      cprValue: c.cprValue,
    })),
  };
}

type TableRowScalarField = "monthLabel" | "spend" | "reach" | "impressions" | "ctr" | "cpc";

function CombinedTotalRowEditor({
  title,
  row,
  headers,
  onChange,
}: {
  title: string;
  row: TableRowData;
  headers: ShareReportData["tableHeaderLabels"];
  onChange: (next: TableRowData) => void;
}) {
  const staticFields: { key: TableRowScalarField; label: string }[] = [
    { key: "monthLabel", label: "Month" },
    { key: "spend", label: "Ad spend" },
    { key: "reach", label: "Reach" },
    { key: "impressions", label: "Impressions" },
    { key: "ctr", label: "CTR (All)" },
    { key: "cpc", label: "CPC (All)" },
  ];

  function patchResultColumn(label: string, costLabel: string, patch: Partial<{ value: string; cprValue: string }>) {
    const existing = row.resultColumns.find((c) => c.label === label);
    const nextColumns = existing
      ? row.resultColumns.map((c) => (c.label === label ? { ...c, ...patch, costLabel } : c))
      : [...row.resultColumns, { label, costLabel, value: patch.value ?? "—", cprValue: patch.cprValue ?? "—" }];
    onChange({ ...row, resultColumns: nextColumns });
  }

  return (
    <div className="rounded-md border border-dash-border bg-dash-bg p-3">
      <p className="text-[12px] font-semibold text-dash-ink">{title}</p>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {staticFields.map(({ key, label }) => (
          <label key={key} className="block">
            <span className="text-[12px] font-medium text-dash-ink-secondary">{label}</span>
            <input
              type="text"
              value={row[key]}
              onChange={(e) => onChange({ ...row, [key]: e.target.value })}
              className="mt-0.5 w-full rounded-md border border-dash-border bg-dash-card px-2.5 py-1.5 text-[14px] tabular-nums text-dash-ink"
            />
          </label>
        ))}
        {headers.resultColumns.map((col) => {
          const dataCol = row.resultColumns.find((r) => r.label === col.label);
          return (
            <div key={col.label} className="sm:col-span-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="text-[12px] font-medium text-dash-ink-secondary">{col.label}</span>
                <input
                  type="text"
                  value={dataCol?.value ?? "—"}
                  onChange={(e) => patchResultColumn(col.label, col.costLabel, { value: e.target.value })}
                  className="mt-0.5 w-full rounded-md border border-dash-border bg-dash-card px-2.5 py-1.5 text-[14px] tabular-nums text-dash-ink"
                />
              </label>
              <label className="block">
                <span className="text-[12px] font-medium text-dash-ink-secondary">{col.costLabel}</span>
                <input
                  type="text"
                  value={dataCol?.cprValue ?? "—"}
                  onChange={(e) => patchResultColumn(col.label, col.costLabel, { cprValue: e.target.value })}
                  className="mt-0.5 w-full rounded-md border border-dash-border bg-dash-card px-2.5 py-1.5 text-[14px] tabular-nums text-dash-ink"
                />
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function patchChartVisualSlide(chart: ShareChartData, patch: Partial<NonNullable<ShareChartData["visualSlide"]>>): ShareChartData {
  if (!chart.visualSlide) return chart;
  return { ...chart, visualSlide: { ...chart.visualSlide, ...patch } };
}

function mergeEditedMetrics<T extends { key: string; label: string; value: string }>(
  original: T[],
  edited: { key: string; value: string }[],
): T[] {
  const byKey = new Map(edited.map((m) => [m.key, m.value]));
  return original.map((m) => (byKey.has(m.key) ? { ...m, value: byKey.get(m.key)! } : m));
}

interface SlideListItem {
  id: string;
  label: string;
  sublabel?: string;
  kind: "cover" | "campaign" | "adset" | "overview" | "combinedTotal" | "metricGuide" | "metaContent";
  visible: boolean;
}

function buildSlideList(share: ShareReportData, visibility: ShareVisibility): SlideListItem[] {
  const items: SlideListItem[] = [];
  items.push({
    id: "cover",
    kind: "cover",
    label: share.accountName || "Cover",
    sublabel: "Cover slide",
    visible: visibility.cover !== false,
  });
  for (const c of share.campaigns) {
    items.push({
      id: `c:${c.campaignName}`,
      kind: "campaign",
      label: c.campaignName,
      sublabel: "Campaign",
      visible: visibility.campaigns[c.campaignName] !== false,
    });
  }
  for (const a of share.adSets) {
    const key = adSetVisibilityKey(a.campaignName, a.adSetName);
    items.push({
      id: `a:${key}`,
      kind: "adset",
      label: a.adSetName || a.campaignName,
      sublabel: a.adSetName ? a.campaignName : "Ad set",
      visible: visibility.adSets[key] !== false,
    });
  }
  if (share.chart?.donutSegments?.length || share.historicalCharts?.length) {
    items.push({
      id: "overview",
      kind: "overview",
      label: share.historicalCharts?.length ? "Monthly overview charts" : "Performance overview",
      sublabel: "Budget + results",
      visible: visibility.overview !== false,
    });
  }
  items.push({
    id: "combinedTotal",
    kind: "combinedTotal",
    label: share.reportType === "DAY_BREAKDOWN" ? "Daily totals and tables" : "Performance overview table",
    sublabel: "Combined Total table",
    visible: visibility.combinedTotal !== false,
  });
  if ((share.metricGuide?.length ?? 0) > 0) {
    items.push({
      id: "metricGuide",
      kind: "metricGuide",
      label: "Metric Abbreviation Guide",
      visible: visibility.metricGuide !== false,
    });
  }
  const base = share.metaContent?.includeStandard === false ? items.filter(item=>item.kind === "cover" || item.kind === "metricGuide") : items;
  return [...base,...(share.metaContent?.pages??[]).map(page=>({id:`meta:${page.id}`,label:page.title,sublabel:page.dateLabel,kind:"metaContent" as const,visible:page.visible!==false}))];
}

function applyVisibilityToShare(share: ShareReportData, visibility: ShareVisibility): ShareReportData {
  return { ...share, visibility };
}

export function ReportSaveStatus({
  editRevision, savedRevision, saveError, publishedAt, returnToGenerateHref,
}: {
  editRevision: number;
  savedRevision: number | null;
  saveError: string | null;
  publishedAt: string | null;
  returnToGenerateHref?: string | null;
}) {
  if (saveError) return (
    <p role="alert" className="rounded-lg border border-dash-error/40 bg-dash-error/10 px-4 py-3 text-sm text-dash-ink">
      {saveError}
    </p>
  );
  if (editRevision !== (savedRevision ?? 0)) return (
    <p role="status" className="rounded-lg border border-dash-border bg-dash-card px-4 py-3 text-sm font-semibold text-dash-ink">
      Unsaved changes. Save to update the report and PowerPoint.
    </p>
  );
  if (savedRevision === null && !publishedAt) return null;
  return (
    <div role="status" className="rounded-lg border border-dash-success/40 bg-dash-success/10 px-4 py-3">
      <p className="text-[14px] font-semibold text-dash-success">
        {savedRevision !== null ? "✓ Saved successfully" : "✓ Previously saved"}
      </p>
      <p className="mt-1 text-[12px] text-dash-ink-secondary">Review the current report and its PowerPoint before sending.</p>
      {returnToGenerateHref && (
        <Link href={returnToGenerateHref} className="mt-2 inline-block text-[14px] font-semibold text-dash-accent hover:underline">
          Return to Generate screen →
        </Link>
      )}
    </div>
  );
}

/** Edit the report and PowerPoint together without changing sharing permissions. */
export function ReportShareReview({
  clientId,
  reportId,
  shareToken,
  returnToGenerateHref,
  syncPowerPointOnPublish = false,
}: {
  clientId: string;
  reportId: string;
  shareToken: string | null;
  /** When set, show a post-publish link back to the wizard Generate screen. */
  returnToGenerateHref?: string | null;
  syncPowerPointOnPublish?: boolean;
}) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [share, setShare] = useState<ShareReportData | null>(null);
  const [metaPages,setMetaPages] = useState<MetaContentPage[]>([]);
  const [campaigns, setCampaigns] = useState<CopySlide[]>([]);
  const [adSets, setAdSets] = useState<CopySlide[]>([]);
  const [visibility, setVisibility] = useState<ShareVisibility | null>(null);
  const [chartEdit, setChartEdit] = useState<ShareChartData | null>(null);
  const [coverEdit, setCoverEdit] = useState<CoverEdit | null>(null);
  const [combinedTotalEdit, setCombinedTotalEdit] = useState<CombinedTotalEdit | null>(null);
  const [selectedSlideId, setSelectedSlideId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [digest, setDigest] = useState<string>();
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"section" | "full">("section");
  // Keep edits made while the PowerPoint is being rendered separate from that save.
  const [editRevision, setEditRevision] = useState(0);
  const [savedRevision, setSavedRevision] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      try {
        const res = await fetchWithTimeout(`/api/clients/${clientId}/reports/${reportId}`, { signal: controller.signal, cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !json?.ok || !json.share) {
          setError(json?.error || "Could not load this report for editing.");
          setLoading(false);
          return;
        }
        if (json.canSyncPpt === false) {
          setError("This older report cannot rebuild its PowerPoint. Generate a fresh report to edit both versions.");
          setLoading(false);
          return;
        }
        setDigest(json.digest);
        const loaded = json.share as ShareReportData;
        setShare(loaded);
        setMetaPages(loaded.metaContent?.pages??[]);
        setCampaigns(json.campaigns ?? []);
        setAdSets(json.adSets ?? []);
        setVisibility(json.visibility ?? defaultShareVisibility(loaded));
        setChartEdit((json.chart as ShareChartData | null) ?? loaded.chart ?? null);
        setCoverEdit({
          accountName: loaded.accountName,
          dateRange: loaded.cover.dateRange,
          healthBadge: loaded.cover.healthBadge,
        });
        setCombinedTotalEdit(cloneCombinedTotalEdit(loaded));
        setPublishedAt(json.publishedAt ?? loaded.publishedAt ?? null);
        setSelectedSlideId("cover");
        setEditRevision(0);
        setSavedRevision(null);
        setSaveError(null);
        setError(null);
      } catch (error) {
        if (!cancelled) setError(requestErrorMessage(error, "Could not load this report. Check your connection and retry."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [clientId, reportId, loadAttempt]);

  const draftShare = useMemo(() => {
    if (!share || !visibility) return null;
    const merged: ShareReportData = {
      ...share,
      ...(share.metaContent ? {metaContent:{...share.metaContent,pages:metaPages}} : {}),
      ...(coverEdit
        ? {
            accountName: coverEdit.accountName,
            cover: {
              ...share.cover,
              dateRange: coverEdit.dateRange,
              healthBadge: coverEdit.healthBadge,
              budgetSummary: "",
            },
          }
        : {}),
      visibility,
      chart: chartEdit ?? share.chart,
      periodRow: combinedTotalEdit?.periodRow ?? share.periodRow,
      mtdRow: combinedTotalEdit?.mtdRow ?? share.mtdRow,
      campaigns: share.campaigns.map((c) => {
        const edited = campaigns.find((x) => x.campaignName === c.campaignName);
        return edited
          ? {
              ...c,
              aiSummary: edited.aiSummary,
              aiInsights: edited.aiInsights,
              metrics: mergeEditedMetrics(c.metrics, edited.metrics),
            }
          : c;
      }),
      adSets: share.adSets.map((a) => {
        const edited = adSets.find((x) => x.campaignName === a.campaignName && x.adSetName === a.adSetName);
        return edited
          ? {
              ...a,
              aiSummary: edited.aiSummary,
              aiInsights: edited.aiInsights,
              metrics: mergeEditedMetrics(a.metrics, edited.metrics),
            }
          : a;
      }),
    };
    return applyVisibilityToShare(merged, visibility);
  }, [share, visibility, campaigns, adSets, chartEdit, coverEdit, combinedTotalEdit,metaPages]);

  const slideList = useMemo(
    () => (draftShare && visibility ? buildSlideList(draftShare, visibility) : []),
    [draftShare, visibility],
  );

  function toggleSlide(item: SlideListItem) {
    if(item.kind === "metaContent"){setMetaPages(pages=>pages.map(page=>page.id===item.id.slice(5)?{...page,visible:!item.visible}:page));return;}
    if (!visibility) return;
    const next = { ...visibility, campaigns: { ...visibility.campaigns }, adSets: { ...visibility.adSets } };
    if (item.kind === "cover") next.cover = !item.visible;
    else if (item.kind === "campaign") {
      const name = item.label;
      next.campaigns[name] = !item.visible;
    } else if (item.kind === "adset") {
      next.adSets[item.id.slice(2)] = !item.visible;
    } else if (item.kind === "overview") next.overview = !item.visible;
    else if (item.kind === "combinedTotal") next.combinedTotal = !item.visible;
    else if (item.kind === "metricGuide") next.metricGuide = !item.visible;
    setVisibility(next);
  }

  async function publish() {
    if (!visibility || saving) return;
    setSaving(true);
    const unconfirmedMessage = syncPowerPointOnPublish
      ? "Saving could not be confirmed. Your edits are still here. Review the draft before saving again."
      : "Saving could not be confirmed. Your edits are still here. Check the report before saving again.";
    try {
      const res = await fetchWithTimeout(`/api/clients/${clientId}/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedDigest: digest,
          shareReview: {
            publish: true,
            target: "all",
            metaPages: metaPages.map(({id,title,note,insight,visible})=>({id,title,note,insight,visible:visible!==false})),
            visibility,
            campaigns: campaigns.map((c) => ({
              campaignName: c.campaignName,
              aiSummary: c.aiSummary,
              aiInsights: c.aiInsights,
              metrics: c.metrics.map((m) => ({ key: m.key, value: m.value })),
            })),
            adSets: adSets.map((c) => ({
              campaignName: c.campaignName,
              adSetName: c.adSetName,
              aiSummary: c.aiSummary,
              aiInsights: c.aiInsights,
              metrics: c.metrics.map((m) => ({ key: m.key, value: m.value })),
            })),
            cover: coverEdit
              ? {
                  accountName: coverEdit.accountName,
                  dateRange: coverEdit.dateRange,
                  healthBadge: coverEdit.healthBadge,
                }
              : undefined,
            combinedTotal: combinedTotalEdit
              ? {
                  periodRow: tableRowForPublish(combinedTotalEdit.periodRow),
                  mtdRow: tableRowForPublish(combinedTotalEdit.mtdRow),
                }
              : undefined,
            chart: chartEdit
              ? {
                  title: chartEdit.title,
                  subtitle: chartEdit.subtitle,
                  totalSpendLabel: chartEdit.totalSpendLabel,
                  footerInsight: chartEdit.footerInsight,
                  snapshot: chartEdit.snapshot,
                  donutSegments: chartEdit.donutSegments,
                  visualSlide: chartEdit.visualSlide
                    ? {
                        title: chartEdit.visualSlide.title,
                        summaryLine: chartEdit.visualSlide.summaryLine,
                        groupedDonutCenterLabel: chartEdit.visualSlide.groupedDonutCenterLabel,
                      }
                    : undefined,
                }
              : undefined,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const message = typeof json?.error === "string" && json.error ? json.error : "Could not save changes. Try again.";
        setSaveError(message);
        showToast(message, "error");
        return;
      }
      if (json.ok !== true || !json.digest || typeof json.digest !== "string" || typeof json.publishedAt !== "string" || !Number.isFinite(Date.parse(json.publishedAt)))
        throw new Error(unconfirmedMessage);
      setDigest(json.digest);
      const ts = json.publishedAt;
      setPublishedAt(ts);
      setSaveError(null);
      setSavedRevision(editRevision);
      setShare((prev) => (prev && draftShare ? { ...draftShare, publishedAt: ts } : prev));
      updateGenerateSnapshotAfterPublish(clientId, reportId, ts);
      showToast("Saved the submitted version of the report and PowerPoint.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setSaveError(unconfirmedMessage);
      showToast(unconfirmedMessage, "error");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="text-[14px] text-dash-ink-secondary">Loading report…</p>;
  }
  if (error || !draftShare || !visibility) {
    return <div className="space-y-3">
      <p role="alert" className="text-[14px] text-dash-error">{error ?? "Report unavailable."}</p>
      <button type="button" className="nre-report-action-secondary" onClick={() => setLoadAttempt(attempt => attempt + 1)}>Retry loading report</button>
    </div>;
  }

  const visibleCount = countVisibleSlides(draftShare);
  const selectedCampaign = selectedSlideId?.startsWith("c:")
    ? campaigns.find((c) => `c:${c.campaignName}` === selectedSlideId)
    : null;
  const selectedAdSet = selectedSlideId?.startsWith("a:")
    ? adSets.find((a) => `a:${adSetVisibilityKey(a.campaignName, a.adSetName ?? "")}` === selectedSlideId)
    : null;
  const selectedMetaPage = selectedSlideId?.startsWith("meta:") ? metaPages.find(page=>page.id === selectedSlideId.slice(5)) : null;
  const coverSelected = selectedSlideId === "cover";
  const overviewSelected = selectedSlideId === "overview";
  const combinedTotalSelected = selectedSlideId === "combinedTotal";
  const hideCombinedPeriodRow =
    draftShare.reportType === "MONTHLY" || !draftShare.periodRow.hasData;
  const hideCombinedMtdRow = !hideCombinedPeriodRow && draftShare.periodRow.sameMonthAsCurrentMTD;

  return (
    <div className="min-w-0 space-y-4">
      <ReportSaveStatus editRevision={editRevision} savedRevision={savedRevision} saveError={saveError}
        publishedAt={publishedAt} returnToGenerateHref={returnToGenerateHref} />

      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-dash-border bg-dash-card/60 p-4">
        <div className="min-w-0 flex-1 basis-72">
          <p className="text-[14px] font-semibold text-dash-ink">{syncPowerPointOnPublish ? "Report draft editor" : "Report editor"}</p>
          <p className="mt-1 text-[12px] text-dash-ink-secondary">
            {visibleCount} sections included. {syncPowerPointOnPublish ? "Save changes to update this draft." : "Save changes to update the report and PowerPoint."}
          </p>
        </div>
        <div className="flex w-full min-w-0 max-w-full flex-wrap gap-2 sm:w-auto">
          {shareToken ? (
            <Link
              href={buildShareReportAbsoluteUrl(shareToken)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md border border-dash-border px-3 py-2 text-[14px] text-dash-ink hover:bg-dash-border"
            >
              View live report
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => void publish()}
            disabled={saving || visibleCount === 0}
            className="rounded-md bg-dash-accent px-4 py-2 text-[14px] font-semibold text-white hover:bg-dash-accent-hover disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-dash-accent"
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>

      <p className="text-[12px] leading-relaxed text-dash-ink-secondary">{syncPowerPointOnPublish ? "Changes update this draft’s browser report and saved PowerPoint. Review both before sending." : "Saving updates the browser report and PowerPoint together. Access settings stay unchanged. Previous emails, downloaded files and Drive copies keep their original contents."}</p>
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]"
        onChangeCapture={() => setEditRevision(previous => previous + 1)}>
        <aside className="min-w-0 max-h-[55vh] overflow-y-auto rounded-xl border border-dash-border bg-dash-card p-3 lg:sticky lg:top-4 lg:max-h-[80vh]">
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-dash-ink-secondary">Report sections</p>
          <ul className="space-y-1">
            {slideList.map((item) => (
              <li key={item.id}>
                <div className={`flex items-start gap-2 rounded-lg border px-2.5 py-2.5 ${selectedSlideId === item.id ? "border-dash-accent/30 bg-dash-accent/10" : "border-transparent hover:bg-dash-bg"}`}>
                  <input
                    type="checkbox"
                    checked={item.visible}
                    onChange={() => toggleSlide(item)}
                    className="mt-1 h-3.5 w-3.5 accent-accent"
                    aria-label={`Include ${item.label}`}
                  />
                  <button
                    type="button"
                    title={item.sublabel ? `${item.label} · ${item.sublabel}` : item.label}
                    onClick={() => setSelectedSlideId(item.id)}
                    className={`min-w-0 flex-1 text-left ${selectedSlideId === item.id ? "text-dash-accent" : "text-dash-ink"}`}
                  >
                    <p className="truncate text-[12px] font-medium">{item.label}</p>
                    {item.sublabel ? <p className="truncate text-[10px] text-dash-ink-secondary">{item.sublabel}</p> : null}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </aside>

        <div className="min-w-0 space-y-4">
          {selectedMetaPage && <div className="rounded-lg border border-dash-border bg-dash-card p-4"><p className="text-sm font-semibold text-dash-ink">Audience / creative section</p><p className="mt-1 text-xs text-dash-ink-secondary">Edit the report text here. Metrics and creative images come from the source data; update them in the report wizard and regenerate.</p><label className="mt-3 block text-sm text-dash-ink">Section title<input value={selectedMetaPage.title} onChange={e=>setMetaPages(pages=>pages.map(page=>page.id===selectedMetaPage.id?{...page,title:e.target.value}:page))} className="mt-1 w-full rounded border border-dash-border bg-dash-bg p-2"/></label>{selectedMetaPage.kind === "summary" && <label className="mt-3 block text-sm text-dash-ink">Campaign summary<textarea aria-label="Campaign summary" value={selectedMetaPage.insight ?? ""} onChange={e=>setMetaPages(pages=>pages.map(page=>page.id === selectedMetaPage.id ? {...page,insight:e.target.value} : page))} maxLength={3000} className="mt-1 min-h-24 w-full rounded border border-dash-border bg-dash-bg p-2"/></label>}<label className="mt-3 block text-sm text-dash-ink">{selectedMetaPage.kind === "summary" ? "Key insights (one per line)" : "Section note"}<textarea aria-label="Section note" value={selectedMetaPage.note} onChange={e=>setMetaPages(pages=>pages.map(page=>page.id===selectedMetaPage.id?{...page,note:e.target.value}:page))} className="mt-1 min-h-24 w-full rounded border border-dash-border bg-dash-bg p-2"/></label></div>}
          {coverSelected && coverEdit ? (
            <div className="rounded-lg border border-dash-border bg-dash-card p-4">
              <p className="text-[14px] font-semibold text-dash-ink">Cover slide</p>
              <p className="mt-0.5 text-[12px] text-dash-ink-secondary">
                Edit cover text, then save your changes.
              </p>
              <label htmlFor="report-cover-name" className="mt-3 block text-[12px] uppercase tracking-wide text-dash-ink-secondary">Client / account name</label>
              <input
                type="text"
                id="report-cover-name"
                value={coverEdit.accountName}
                onChange={(e) => setCoverEdit((c) => (c ? { ...c, accountName: e.target.value } : c))}
                className="mt-1 w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-[14px] text-dash-ink"
              />
              <label htmlFor="report-cover-dates" className="mt-2 block text-[12px] uppercase tracking-wide text-dash-ink-secondary">Date range</label>
              <input
                type="text"
                id="report-cover-dates"
                value={coverEdit.dateRange}
                onChange={(e) => setCoverEdit((c) => (c ? { ...c, dateRange: e.target.value } : c))}
                className="mt-1 w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-[14px] text-dash-ink"
              />

            </div>
          ) : null}

          {(selectedCampaign || selectedAdSet) && (
            <div className="rounded-lg border border-dash-border bg-dash-card p-4">
              <p className="text-[14px] font-semibold text-dash-ink">
                {selectedCampaign?.campaignName ?? selectedAdSet?.adSetName}
              </p>
              {selectedAdSet ? (
                <p className="text-[12px] text-dash-ink-secondary">{selectedAdSet.campaignName}</p>
              ) : null}
              <label className="mt-3 block text-[12px] uppercase tracking-wide text-dash-ink-secondary">Summary</label>
              <textarea
                value={selectedCampaign?.aiSummary ?? selectedAdSet?.aiSummary ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  if (selectedCampaign) {
                    setCampaigns((prev) =>
                      prev.map((row) => (row.campaignName === selectedCampaign.campaignName ? { ...row, aiSummary: v } : row)),
                    );
                  } else if (selectedAdSet) {
                    setAdSets((prev) =>
                      prev.map((row) =>
                        row.campaignName === selectedAdSet.campaignName && row.adSetName === selectedAdSet.adSetName
                          ? { ...row, aiSummary: v }
                          : row,
                      ),
                    );
                  }
                }}
                rows={3}
                className="mt-1 w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-[14px] text-dash-ink"
              />
              <label className="mt-2 block text-[12px] uppercase tracking-wide text-dash-ink-secondary">Key insights</label>
              <textarea
                value={selectedCampaign?.aiInsights ?? selectedAdSet?.aiInsights ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  if (selectedCampaign) {
                    setCampaigns((prev) =>
                      prev.map((row) => (row.campaignName === selectedCampaign.campaignName ? { ...row, aiInsights: v } : row)),
                    );
                  } else if (selectedAdSet) {
                    setAdSets((prev) =>
                      prev.map((row) =>
                        row.campaignName === selectedAdSet.campaignName && row.adSetName === selectedAdSet.adSetName
                          ? { ...row, aiInsights: v }
                          : row,
                      ),
                    );
                  }
                }}
                rows={3}
                className="mt-1 w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-[14px] text-dash-ink"
              />
              {(selectedCampaign?.metrics.length ?? selectedAdSet?.metrics.length ?? 0) > 0 ? (
                <>
                  <p className="mt-4 text-[12px] uppercase tracking-wide text-dash-ink-secondary">Metric tiles</p>
                  <p className="mt-0.5 text-[12px] text-dash-ink-secondary">
                    Save edits to update this report.
                  </p>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {(selectedCampaign?.metrics ?? selectedAdSet?.metrics ?? []).map((metric) => (
                      <label key={metric.key} className="block">
                        <span className="text-[12px] font-medium text-dash-ink-secondary">{metric.label}</span>
                        <input
                          type="text"
                          value={metric.value}
                          onChange={(e) => {
                            const v = e.target.value;
                            if (selectedCampaign) {
                              setCampaigns((prev) =>
                                prev.map((row) =>
                                  row.campaignName === selectedCampaign.campaignName
                                    ? {
                                        ...row,
                                        metrics: row.metrics.map((m) => (m.key === metric.key ? { ...m, value: v } : m)),
                                      }
                                    : row,
                                ),
                              );
                            } else if (selectedAdSet) {
                              setAdSets((prev) =>
                                prev.map((row) =>
                                  row.campaignName === selectedAdSet.campaignName && row.adSetName === selectedAdSet.adSetName
                                    ? {
                                        ...row,
                                        metrics: row.metrics.map((m) => (m.key === metric.key ? { ...m, value: v } : m)),
                                      }
                                    : row,
                                ),
                              );
                            }
                          }}
                          className="mt-0.5 w-full rounded-md border border-dash-border bg-dash-bg px-2.5 py-1.5 text-[14px] tabular-nums text-dash-ink"
                        />
                      </label>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          )}

          {combinedTotalSelected && combinedTotalEdit && draftShare && !["HISTORICAL", "DAY_BREAKDOWN"].includes(draftShare.reportType) ? (
            <div className="rounded-lg border border-dash-border bg-dash-card p-4">
              <p className="text-[14px] font-semibold text-dash-ink">Monthly Campaign Performance Overview</p>
              <p className="mt-0.5 text-[12px] text-dash-ink-secondary">
                Edit table values, then save your changes.
              </p>
              <div className="mt-4 space-y-3">
                {!hideCombinedPeriodRow ? (
                  <CombinedTotalRowEditor
                    title="Previous month row"
                    row={combinedTotalEdit.periodRow}
                    headers={draftShare.tableHeaderLabels}
                    onChange={(periodRow) => setCombinedTotalEdit((prev) => (prev ? { ...prev, periodRow } : prev))}
                  />
                ) : null}
                {!hideCombinedMtdRow ? (
                  <CombinedTotalRowEditor
                    title="This period row"
                    row={combinedTotalEdit.mtdRow}
                    headers={draftShare.tableHeaderLabels}
                    onChange={(mtdRow) => setCombinedTotalEdit((prev) => (prev ? { ...prev, mtdRow } : prev))}
                  />
                ) : null}
              </div>
            </div>
          ) : null}

          {combinedTotalSelected && ["HISTORICAL", "DAY_BREAKDOWN"].includes(draftShare.reportType) ? (
            <p className="rounded-lg border border-dash-border p-4 text-sm text-dash-ink-secondary">These tables use your selected CSV data. Review them in the preview; use the visibility control to include or hide them. To change the reporting data or dates, return to the report setup.</p>
          ) : null}

          {overviewSelected && chartEdit ? (
            <div className="rounded-lg border border-dash-border bg-dash-card p-4">
              <p className="text-[14px] font-semibold text-dash-ink">Month to date overview</p>
              <p className="mt-0.5 text-[12px] text-dash-ink-secondary">
                Edit chart text, then save your changes.
              </p>
              <label className="mt-3 block text-[12px] uppercase tracking-wide text-dash-ink-secondary">Title</label>
              <input
                type="text"
                value={chartEdit.title}
                onChange={(e) => {
                  const title = e.target.value;
                  setChartEdit((c) => (c ? patchChartVisualSlide({ ...c, title }, { title }) : c));
                }}
                className="mt-1 w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-[14px] text-dash-ink"
              />
              <label className="mt-2 block text-[12px] uppercase tracking-wide text-dash-ink-secondary">Subtitle</label>
              <input
                type="text"
                value={chartEdit.subtitle}
                onChange={(e) => setChartEdit((c) => (c ? { ...c, subtitle: e.target.value } : c))}
                className="mt-1 w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-[14px] text-dash-ink"
              />
              <p className="mt-4 text-[12px] uppercase tracking-wide text-dash-ink-secondary">KPI tiles</p>
              <label className="mt-2 block">
                <span className="text-[12px] font-medium text-dash-ink-secondary">Total ad spend this month</span>
                <input
                  type="text"
                  value={chartEdit.snapshot.mtdSpendLabel}
                  onChange={(e) =>
                    setChartEdit((c) =>
                      c ? { ...c, snapshot: { ...c.snapshot, mtdSpendLabel: e.target.value } } : c,
                    )
                  }
                  className="mt-0.5 w-full rounded-md border border-dash-border bg-dash-bg px-2.5 py-1.5 text-[14px] tabular-nums text-dash-ink"
                />
              </label>
              {(chartEdit.snapshot.objectives?.length ?? 0) > 0 ? (
                <div className="mt-3 space-y-3">
                  <p className="text-[12px] uppercase tracking-wide text-dash-ink-secondary">Objective blocks</p>
                  {chartEdit.snapshot.objectives!.map((obj, i) => (
                    <div key={`${obj.label}-${i}`} className="rounded-md border border-dash-border bg-dash-bg p-3">
                      <p className="text-[12px] font-semibold text-dash-ink">{obj.label}</p>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {(
                          [
                            ["resultsValue", "Results"],
                            ["cprValue", obj.cprLabel],
                            ["spendFormatted", "Spend"],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="block">
                            <span className="text-[12px] font-medium text-dash-ink-secondary">{label}</span>
                            <input
                              type="text"
                              value={obj[key]}
                              onChange={(e) =>
                                setChartEdit((c) => {
                                  if (!c) return c;
                                  const objectives = c.snapshot.objectives!.map((o, j) =>
                                    j === i ? { ...o, [key]: e.target.value } : o,
                                  );
                                  const primary = objectives[0];
                                  return {
                                    ...c,
                                    snapshot: {
                                      ...c.snapshot,
                                      objectives,
                                      ...(primary
                                        ? {
                                            primaryResultsValue: primary.resultsValue,
                                            primaryResultsLabel: primary.label,
                                            primaryCprValue: primary.cprValue,
                                            primaryCprLabel: primary.cprLabel,
                                            primarySpendFormatted: primary.spendFormatted,
                                          }
                                        : {}),
                                    },
                                  };
                                })
                              }
                              className="mt-0.5 w-full rounded-md border border-dash-border bg-dash-card px-2.5 py-1.5 text-[14px] tabular-nums text-dash-ink"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[
                    { key: "primarySpendFormatted", label: "Ad spend (objective)" },
                    { key: "primaryResultsValue", label: chartEdit.snapshot.primaryResultsLabel },
                    { key: "primaryCprValue", label: chartEdit.snapshot.primaryCprLabel },
                  ].map((field) => (
                    <label key={field.key} className="block">
                      <span className="text-[12px] font-medium text-dash-ink-secondary">{field.label}</span>
                      <input
                        type="text"
                        value={(chartEdit.snapshot[field.key as keyof typeof chartEdit.snapshot] as string) ?? ""}
                        onChange={(e) =>
                          setChartEdit((c) =>
                            c ? { ...c, snapshot: { ...c.snapshot, [field.key]: e.target.value } } : c,
                          )
                        }
                        className="mt-0.5 w-full rounded-md border border-dash-border bg-dash-bg px-2.5 py-1.5 text-[14px] tabular-nums text-dash-ink"
                      />
                    </label>
                  ))}
                </div>
              )}
              <label className="mt-3 block text-[12px] uppercase tracking-wide text-dash-ink-secondary">Total spend (donut center)</label>
              <input
                type="text"
                value={chartEdit.totalSpendLabel}
                onChange={(e) => {
                  const totalSpendLabel = e.target.value;
                  setChartEdit((c) =>
                    c ? patchChartVisualSlide({ ...c, totalSpendLabel }, { groupedDonutCenterLabel: totalSpendLabel }) : c,
                  );
                }}
                className="mt-1 w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-[14px] tabular-nums text-dash-ink"
              />
              <p className="mt-4 text-[12px] uppercase tracking-wide text-dash-ink-secondary">Donut legend</p>
              <div className="mt-2 space-y-3">
                {chartEdit.donutSegments.map((seg, i) => (
                  <div key={`${seg.name}-${i}`} className="rounded-md border border-dash-border bg-dash-bg p-3">
                    <label className="block text-[12px] font-medium text-dash-ink-secondary">Campaign name</label>
                    <input
                      type="text"
                      value={seg.name}
                      onChange={(e) =>
                        setChartEdit((c) => {
                          if (!c) return c;
                          const donutSegments = c.donutSegments.map((s, j) =>
                            j === i ? { ...s, name: e.target.value } : s,
                          );
                          return { ...c, donutSegments };
                        })
                      }
                      className="mt-0.5 w-full rounded-md border border-dash-border bg-dash-card px-2.5 py-1.5 text-[14px] text-dash-ink"
                    />
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[12px] font-medium text-dash-ink-secondary">% of spend</span>
                        <input
                          type="text"
                          value={String(seg.percentage)}
                          onChange={(e) =>
                            setChartEdit((c) => {
                              if (!c) return c;
                              const pct = parseFloat(e.target.value) || 0;
                              const donutSegments = c.donutSegments.map((s, j) =>
                                j === i ? { ...s, percentage: pct } : s,
                              );
                              return { ...c, donutSegments };
                            })
                          }
                          className="mt-0.5 w-full rounded-md border border-dash-border bg-dash-card px-2.5 py-1.5 text-[14px] tabular-nums text-dash-ink"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[12px] font-medium text-dash-ink-secondary">Spend amount</span>
                        <input
                          type="text"
                          value={seg.spendLabel}
                          onChange={(e) =>
                            setChartEdit((c) => {
                              if (!c) return c;
                              const donutSegments = c.donutSegments.map((s, j) =>
                                j === i ? { ...s, spendLabel: e.target.value } : s,
                              );
                              return { ...c, donutSegments };
                            })
                          }
                          className="mt-0.5 w-full rounded-md border border-dash-border bg-dash-card px-2.5 py-1.5 text-[14px] tabular-nums text-dash-ink"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
              <label className="mt-3 block text-[12px] uppercase tracking-wide text-dash-ink-secondary">Summary line</label>
              <input
                type="text"
                value={chartEdit.visualSlide?.summaryLine ?? chartEdit.footerInsight ?? ""}
                placeholder="e.g. Total Spend: $3,401 | Meta Form Leads: 32 · $88.26 CPL | Website Leads: 0 · N/A CPL"
                onChange={(e) => {
                  const summaryLine = e.target.value;
                  setChartEdit((c) =>
                    c
                      ? patchChartVisualSlide({ ...c, footerInsight: summaryLine }, { summaryLine })
                      : c,
                  );
                }}
                className="mt-1 w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-[14px] text-dash-ink"
              />
            </div>
          ) : null}

          <div className="min-w-0 overflow-hidden rounded-xl border border-dash-border">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dash-border bg-dash-card px-4 py-3">
              <p className="text-[12px] font-semibold text-dash-ink">{previewMode === "section" ? "Selected section preview" : "Full report preview"}</p>
              <div className="flex rounded-lg border border-dash-border p-0.5" role="group" aria-label="Preview scope">
                {(["section", "full"] as const).map(scope => <button key={scope} type="button" aria-pressed={previewMode === scope} onClick={() => setPreviewMode(scope)} className={`rounded-md px-2.5 py-1.5 text-[12px] ${previewMode === scope ? "bg-dash-border text-dash-ink" : "text-dash-ink-secondary"}`}>{scope === "section" ? "Selected section" : "Full report"}</button>)}
              </div>
            </div>
            <ShareReportView mode="preview" data={previewMode === "full" ? draftShare : { ...draftShare, ...(draftShare.metaContent?{metaContent:{...draftShare.metaContent,pages:selectedMetaPage?[selectedMetaPage]:[]}}:{}), visibility: {
              cover: coverSelected, overview: overviewSelected, combinedTotal: combinedTotalSelected,
              metricGuide: selectedSlideId === "metricGuide",
              campaigns: Object.fromEntries(draftShare.campaigns.map(c => [c.campaignName, c.campaignName === selectedCampaign?.campaignName])),
              adSets: Object.fromEntries(draftShare.adSets.map(a => [adSetVisibilityKey(a.campaignName, a.adSetName ?? ""), a.campaignName === selectedAdSet?.campaignName && a.adSetName === selectedAdSet?.adSetName])),
            } }} />
          </div>
        </div>
      </div>
    </div>
  );
}
