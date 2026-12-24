import { describe, expect, it, beforeEach, vi } from "vitest";
import {
  wizardReportResumeUrl,
  clearWizardGenerateSnapshot,
  invalidateGenerateSnapshotDrive,
  loadWizardGenerateSnapshot,
  saveWizardGenerateSnapshot,
  updateGenerateSnapshotAfterPublish,
  type WizardGenerateSnapshot,
} from "../wizard-generate-snapshot";

const clientId = "client-test";
const snapshot: WizardGenerateSnapshot = {
  version: 1,
  reportId: "report-1",
  downloadUrl: "/api/reports/report-1/download",
  shareToken: "tok",
  platform: "META",
  reportType: "WEEKLY",
  dateMode: "last7",
  customStart: "",
  customEnd: "",
  dateBounds: { minIso: "2026-08-01", maxIso: "2026-08-26" },
  weeklyOptions: {
    last7: { startIso: "2026-08-20", endIso: "2026-08-26" },
    prev7: { startIso: "2026-08-13", endIso: "2026-08-19" },
    last14: { startIso: "2026-08-13", endIso: "2026-08-26" },
  },
  mtdRange: { startIso: "2026-08-01", endIso: "2026-08-26" },
  monthComparisonOptions: null,
  dailyMetricKeys: ["landing_page_views"],
  dailyExcludedMetricKeys: ["reach"],
  comparisonMetricKeys: ["impressions", "cpc_all"],
  metricHeaderProfile: { all: ["Link clicks"], campaigns: { example: ["Link clicks"] } },
  csvHeaders: ["Impressions", "CPC (all)"],
  comparisonPreset: "thisWeek",
  comparisonPeriodA: null,
  comparisonPeriodB: null,
  historicalMonthCount: 4,
  previewKind: "normal",
  previewStatus: "idle",
  data: null,
  comparisonData: null,
  historicalData: null,
  dayBreakdownData: null,
  selectedCampaigns: ["Campaign A"],
  driveView: "collapsed",
  driveSaveUrl: null,
  rememberedFolder: null,
  publishedAt: null,
};

describe("wizard-generate-snapshot", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    });
    clearWizardGenerateSnapshot(clientId);
  });

  it("falls back to the completed report for legacy links-only Weekly defaults", () => {
    saveWizardGenerateSnapshot(clientId, {
      ...snapshot, dateBounds: null, weeklyOptions: null, selectedCampaigns: [],
      reportSelection: null, automationReportConfiguration: null,
    });
    expect(loadWizardGenerateSnapshot(clientId, snapshot.reportId)).toBeNull();
  });

  it("round-trips a snapshot for the same report id", () => {
    saveWizardGenerateSnapshot(clientId, snapshot);
    expect(loadWizardGenerateSnapshot(clientId, "report-1")).toEqual(snapshot);
    expect(loadWizardGenerateSnapshot(clientId, "other")).toBeNull();
  });

  it("preserves the exact automation choices across refresh and later Drive snapshot updates", () => {
    const automationReportConfiguration: NonNullable<WizardGenerateSnapshot["automationReportConfiguration"]> = {
      campaignNames: ["Campaign A"], showBudget: true,
      wizardOptions: {
        selectedAdSets: ["ad-set-a"],
        selectedMetrics: [{ key: "spend", label: "AD SPEND", format: "currency", csvName: "Amount spent" }],
        campaignObjectives: { "campaign a": { resultLabel: "LEADS", costLabel: "COST PER LEAD" } },
        campaignMetricOverrides: { "campaign a": ["spend"] },
        csvAlignResults: false,
      },
    };
    saveWizardGenerateSnapshot(clientId, { ...snapshot, automationReportConfiguration });
    const restored = loadWizardGenerateSnapshot(clientId, snapshot.reportId)!;
    expect(restored.automationReportConfiguration).toEqual(automationReportConfiguration);
    updateGenerateSnapshotAfterPublish(clientId, snapshot.reportId, "2026-12-17T10:00:00Z");
    expect(loadWizardGenerateSnapshot(clientId, snapshot.reportId)?.automationReportConfiguration).toEqual(automationReportConfiguration);
  });

  it("clear removes stored snapshot", () => {
    saveWizardGenerateSnapshot(clientId, snapshot);
    clearWizardGenerateSnapshot(clientId);
    expect(loadWizardGenerateSnapshot(clientId, "report-1")).toBeNull();
  });

  it("invalidateGenerateSnapshotDrive clears drive success so save can run again", () => {
    saveWizardGenerateSnapshot(clientId, {
      ...snapshot,
      driveView: "success",
      driveSaveUrl: "https://drive.google.com/file/d/abc/view",
      publishedAt: "2026-08-31T12:00:00.000Z",
    });
    invalidateGenerateSnapshotDrive(clientId, "report-1");
    const loaded = loadWizardGenerateSnapshot(clientId, "report-1");
    expect(loaded?.driveView).toBe("collapsed");
    expect(loaded?.driveSaveUrl).toBeNull();
    expect(loaded?.publishedAt).toBe("2026-08-31T12:00:00.000Z");
  });

  it("updateGenerateSnapshotAfterPublish stores publish metadata and clears drive success", () => {
    saveWizardGenerateSnapshot(clientId, {
      ...snapshot,
      driveView: "success",
      driveSaveUrl: "https://drive.google.com/file/d/abc/view",
    });
    updateGenerateSnapshotAfterPublish(clientId, "report-1", "2026-08-31T12:00:00.000Z");
    const loaded = loadWizardGenerateSnapshot(clientId, "report-1");
    expect(loaded?.publishedAt).toBe("2026-08-31T12:00:00.000Z");
    expect(loaded?.driveView).toBe("collapsed");
    expect(loaded?.driveSaveUrl).toBeNull();
  });
  it("retains the exact API source session when restoring the completed report", () => {
    const source={...snapshot,dataSourceMode:"api" as const,uploadSessionId:"550e8400-e29b-41d4-a716-446655440000"};
    saveWizardGenerateSnapshot(clientId,source);
    expect(loadWizardGenerateSnapshot(clientId,source.reportId)).toEqual(source);
  });

  it("restores the exact per-report template with a completed report", () => {
    saveWizardGenerateSnapshot(clientId, {...snapshot,reportDesign:{kind:"agency",id:"approved-design"}});
    expect(loadWizardGenerateSnapshot(clientId,"report-1")?.reportDesign).toEqual({kind:"agency",id:"approved-design"});
  });

});


it("keeps completed reports recoverable on refresh without losing other URL choices", () => {
 const url=wizardReportResumeUrl("https://nextreport.net/clients/example/reports/new?view=full#report", "saved-report");
 expect(url).toBe("/clients/example/reports/new?view=full&resumeReport=saved-report#report");
 expect(wizardReportResumeUrl("https://nextreport.net"+url,null)).toBe("/clients/example/reports/new?view=full#report");
});
