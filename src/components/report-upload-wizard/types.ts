import type { SelectedMetric } from "@/lib/nre/available-metrics";
import type { WizardReportType } from "@/lib/validators/report-wizard";
import type { ReportData, ComparisonReportData } from "@/lib/nre/report-data";
import type { HistoricalReportData } from "@/lib/nre/historical-report-data";
import type { DayBreakdownReportData } from "@/lib/nre/day-breakdown-report-data";
import type { ValidationIssue } from "@/lib/nre/validate";
import type { ObjectiveInfo } from "@/lib/nre/result-type-map";
import type { AdSetGroup } from "@/lib/nre/ad-sets";
import type { CsvDateGuidance } from "@/lib/nre/csv-date-guidance";
import type { TEMPLATES } from "@/lib/validators/client";
import type { ReportBrandingMode } from "@/lib/report-branding";

export type Step = 1 | 2 | 3 | 4;

export type WizardPlatformChoice = "META" | "GOOGLE" | "TIKTOK" | "GA4";

export type AnalyzeStatus = "idle" | "loading" | "invalid" | "error";
export type PreviewStatus = "idle" | "loading" | "invalid" | "error";
export type GenerateStatus = "idle" | "loading" | "done" | "error";
export type DateMode = "last7" | "prev7" | "last14" | "custom";
export type ReportTypeValue = WizardReportType;
export type ComparisonPreset = "thisWeek" | "last15" | "last30" | "thisMonth" | "custom";
export type PreviewKind = "normal" | "comparison" | "historical" | "dayBreakdown";
export type DriveView = "collapsed" | "editing" | "success";

export interface RememberedDriveFolder {
  id: string;
  name: string;
}

export interface DateRangeIso {
  startIso: string;
  endIso: string;
}

export interface DateSelection {
  mode: DateMode;
  customStart?: string;
  customEnd?: string;
}

export type MetaSyncDiagnosticsSummary = {
  mappedResultsSum: number;
  rowCount: number;
  rowsWithResultsField: number;
  rowsWithObjectiveResultsField: number;
  rowsWithPixelInActions: number;
  rowsWithOnsiteWebLeadInActions?: number;
  rowsWithUncostedOffsiteInResults?: number;
  rowsWithMeaningfulConversionFields?: number;
  rowsWithCostedWebsiteOrLeadInResults?: number;
  rowsWithCostedLeadInResults?: number;
  sampleActionTypes?: string[];
  sampleCostedResultIndicators?: string[];
  usedCampaignLevelConversionFallback?: boolean;
  deployCommit: string | null;
};

export type ApiSyncMeta = {
  campaignLabels?: Record<string,string>;
  accountTimezone?: string;
  accountCurrency?: string;
  linkedMetaAdAccountId?: string | null;
  linkedMetaAdAccountName?: string | null;
  previousMonthWarning?: string;
  metaSyncDiagnostics?: MetaSyncDiagnosticsSummary;
  mergedWithManualReference?: boolean;
  previousMonthSynced?: boolean;
  hasPreviousMonthData?: boolean;
  previousMonthCampaigns?: string[];
  previousMonthSelectedCampaigns?: string[] | null;
  previousMonthUpdatedAt?: string | null;
  campaignPeriodReachMaps?: { byRangeKey: Record<string, Record<string, number>> };
  metaAdAccountId?: string;
};

export interface ReportUploadWizardProps {
  initialReportingTask?: ReturnType<typeof import("@/lib/reporting-desk/workflow").routineWizardSetup>;
  automationScheduleId?: string;
  automationCadence?: "WEEKLY" | "MONTHLY";
  automationSettings?: import("@/lib/report-schedules/calendar").ScheduleSettings | null;
  /** Scopes cross-client import preferences to the signed-in user. */
  userId?: string;
  clientId: string;
  clientName: string;
  linkedMetaAdAccountId?: string | null;
  linkedMetaAdAccountName?: string | null;
  clientTimezone: string;
  clientCurrency?: string;
  currencySymbol: string;
  hasGoogleDriveConnected: boolean;
  initialDriveConnection?: import("@/lib/drive-connection-status").DriveConnectionStatus;
  initialLastDriveFolderId: string | null;
  initialLastDriveFolderName: string | null;
  hasPreviousMonthData: boolean;
  initialPreviousMonthDataUpdatedAt: string | null;
  initialPreviousMonthCampaigns?: string[];
  initialPreviousMonthSelectedCampaigns?: string[] | null;
  initialPreviousMonthCampaignSpend?: Record<string, number>;
  clientTemplate: (typeof TEMPLATES)[number];
  metaConnected?: boolean;
  metaConnectedName?: string | null;
  metaConfigured?: boolean;
  apiSyncEnabled?: boolean;
  googleAdsConfigured?: boolean;
  googleAdsConnected?: boolean;
  tiktokConfigured?: boolean;
  tiktokConnected?: boolean;
  hasGa4Property?: boolean;
  ga4Connected?: boolean;
  showTikTokOption?: boolean;
  clientMonthlyBudget?: number | null;
  clientShowBudgetPacingOnCover?: boolean;
  /** Account white-label — cover slide + share/email (see report-branding.ts). */
  initialAgencyName?: string | null;
  initialReportBrandingMode?: ReportBrandingMode;
  initialShowAgencyNameOnCover?: boolean;
  /** Prefill agency name when unset (usually User.name). */
  accountDisplayName?: string | null;
}

/** Re-exported domain types used across step components. */
export type {
  ReportData,
  ComparisonReportData,
  HistoricalReportData,
  DayBreakdownReportData,
  ValidationIssue,
  SelectedMetric,
  ObjectiveInfo,
  AdSetGroup,
  CsvDateGuidance,
};
