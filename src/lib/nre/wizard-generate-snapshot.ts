import type { CsvMetricHeaderProfile } from "@/lib/nre/csv-metric-evidence";
import type { ComparisonReportData, ReportData } from "@/lib/nre/report-data";
import type { HistoricalReportData } from "@/lib/nre/historical-report-data";
import type { DayBreakdownReportData } from "@/lib/nre/day-breakdown-report-data";

import type { WizardReportType } from "@/lib/validators/report-wizard";

const SNAPSHOT_VERSION = 1 as const;

export interface WizardGenerateSnapshot {
  version: typeof SNAPSHOT_VERSION;
  reportId: string;
  automationReportConfiguration?: import("@/lib/report-schedules/wizard-options").AutomationReportConfiguration | null;
  reportDesign?: import("./report-design-selection").ReportDesignSelection;
  uploadSessionId?: string | null;
  dataSourceMode?: "csv" | "api";
  downloadUrl: string;
  shareToken: string | null;
  platform: "META" | "GOOGLE" | "TIKTOK";
  reportType: WizardReportType;
  reportSelection?: import("@/lib/nre/meta-report-content/selection").MetaReportSelection | null;
  dateMode: "last7" | "prev7" | "last14" | "custom";
  customStart: string;
  customEnd: string;
  dateBounds: { minIso: string; maxIso: string } | null;
  weeklyOptions: {
    last7: { startIso: string; endIso: string };
    prev7: { startIso: string; endIso: string };
    last14: { startIso: string; endIso: string };
  } | null;
  mtdRange: { startIso: string; endIso: string } | null;
  monthComparisonOptions: { periodA: { startIso: string; endIso: string }; periodB: { startIso: string; endIso: string } } | null;
  comparisonMetricKeys?: string[];
  dailyMetricKeys?: string[];
  dailyExcludedMetricKeys?: string[];
  csvHeaders?: string[];
  metricHeaderProfile?: CsvMetricHeaderProfile | null;
  comparisonPreset: "thisWeek" | "last15" | "last30" | "thisMonth" | "custom";
  comparisonPeriodA: { startIso: string; endIso: string } | null;
  comparisonPeriodB: { startIso: string; endIso: string } | null;
  historicalMonthCount: number;
  previewKind: "normal" | "comparison" | "historical" | "dayBreakdown";
  previewStatus: "idle" | "loading" | "invalid" | "error";
  data: ReportData | null;
  comparisonData: ComparisonReportData | null;
  historicalData: HistoricalReportData | null;
  dayBreakdownData: DayBreakdownReportData | null;
  selectedCampaigns: string[];
  driveView: "collapsed" | "editing" | "success";
  driveSaveUrl: string | null;
  rememberedFolder: { id: string; name: string } | null;
  /** Set after Review → Publish; gates updated PPT on the generate screen. */
  publishedAt: string | null;
}

function storageKey(clientId: string): string {
  return `nre.wizardGenerate.${clientId}`;
}

function parseSnapshot(raw: string): WizardGenerateSnapshot | null {
  try {
    const parsed = JSON.parse(raw) as WizardGenerateSnapshot;
    if (parsed?.version !== SNAPSHOT_VERSION || typeof parsed.reportId !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveWizardGenerateSnapshot(clientId: string, snapshot: WizardGenerateSnapshot): void {
  try {
    sessionStorage.setItem(storageKey(clientId), JSON.stringify(snapshot));
  } catch {
    /* private mode / quota */
  }
}

export function loadWizardGenerateSnapshot(clientId: string, reportId: string): WizardGenerateSnapshot | null {
  try {
    const raw = sessionStorage.getItem(storageKey(clientId));
    if (!raw) return null;
    const snapshot = parseSnapshot(raw);
    if (!snapshot || snapshot.reportId !== reportId) return null;
    // Older links-only restores stored a new import's defaults under the
    // completed report ID. Recover these from the owner's report instead.
    if (!snapshot.selectedCampaigns?.length && !snapshot.reportSelection &&
        !snapshot.data && !snapshot.comparisonData && !snapshot.dayBreakdownData &&
        !snapshot.historicalData && !snapshot.automationReportConfiguration) return null;
    return snapshot;
  } catch {
    return null;
  }
}

export function clearWizardGenerateSnapshot(clientId: string): void {
  try {
    sessionStorage.removeItem(storageKey(clientId));
  } catch {
    /* private mode */
  }
}

/** After publish regenerates the PPTX, allow saving the updated deck to Drive again. */
export function updateGenerateSnapshotAfterPublish(
  clientId: string,
  reportId: string,
  publishedAt: string,
): void {
  const snapshot = loadWizardGenerateSnapshot(clientId, reportId);
  if (!snapshot) return;
  saveWizardGenerateSnapshot(clientId, {
    ...snapshot,
    publishedAt,
    driveView: "collapsed",
    driveSaveUrl: null,
  });
}

/** @deprecated Use updateGenerateSnapshotAfterPublish */
export function invalidateGenerateSnapshotDrive(clientId: string, reportId: string): void {
  const snapshot = loadWizardGenerateSnapshot(clientId, reportId);
  if (!snapshot) return;
  saveWizardGenerateSnapshot(clientId, {
    ...snapshot,
    driveView: "collapsed",
    driveSaveUrl: null,
  });
}

/** Keep completed report links recoverable on refresh; unfinished imports are not persisted. */
export function wizardReportResumeUrl(currentUrl: string, reportId: string | null): string {
  const url = new URL(currentUrl);
  if (reportId) url.searchParams.set("resumeReport", reportId);
  else url.searchParams.delete("resumeReport");
  return url.pathname + url.search + url.hash;
}
