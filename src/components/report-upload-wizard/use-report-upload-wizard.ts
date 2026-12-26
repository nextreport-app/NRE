"use client";
import { normalizeMetaAccountId } from "@/lib/meta-client-account";
import { matchCampaigns, readSetup, setupKey, setupMismatch, storeSetup, viewKey, viewMetrics, type WizardSetup } from "./saved-setup";
import { useDriveOptions } from "@/components/drive-export-options";
import { recoveredWizardReport } from "@/lib/nre/recovered-wizard-report";
import { wizardReportResumeUrl } from "@/lib/nre/wizard-generate-snapshot";
import { fetchWithTimeout } from "@/lib/browser-request";
import type { DriveConnectionStatus } from "@/lib/drive-connection-status";
import { announceConnectionChange } from "@/components/connection-workflow";
import { readOperationResponse } from "@/lib/read-operation-response";
import type { AutomationReportConfiguration, ScheduledWizardOptions } from "@/lib/report-schedules/wizard-options";
import { campaignSpendRequestKey } from "@/lib/nre/campaign-selection-spend";
import {metaReportTitle,type MetaReportSelection} from "@/lib/nre/meta-report-content/selection";
import { formatClientCalendarDate, formatClientCalendarRange } from "@/lib/client-date-format";
import { fetchWizardUpload, uploadFailureMessage } from "./upload-transport";
import { dailyMainTablePages } from "@/lib/nre/daily-report-presentation";
import { selectedMetricHeaders, type CsvMetricHeaderProfile } from "@/lib/nre/csv-metric-evidence";
import { dailyBaseMetrics, dailyMetricIsExcluded, expandDailyExclusions } from "@/lib/nre/daily-metric-selection";
import { alignCsvRange, alignCsvSelection, alignCsvComparison, csvReportingCalendar } from "@/lib/nre/csv-reporting-calendar";
import { dailyOptionalMetrics } from "@/lib/nre/daily-extra-metrics";
import { comparisonSummaryPages } from "@/lib/nre/comparison-summary-pagination";
import { comparisonOptionalMetrics, isComparisonCoreMetric, paginateComparisonMetrics } from "@/lib/nre/comparison-extra-metrics";
import { comparisonPresetPeriods } from "@/lib/nre/comparison-period-selection";

import { paginateExtraMetrics } from "@/lib/nre/metric-pagination";
import { historicalPeriods, selectedSinglePeriod, monthlySelectionFromBounds, previousCompleteMonth, reportCalendarYesterday } from "@/lib/nre/report-period-selection";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  clearWizardGenerateSnapshot,
  loadWizardGenerateSnapshot,
  saveWizardGenerateSnapshot,
  type WizardGenerateSnapshot,
} from "@/lib/nre/wizard-generate-snapshot";
import { extractDriveFolderIdFromLink } from "@/lib/drive-link";
import {
  evaluateAddMetric,
  filterAddableMetrics,
  MAX_METRICS_PER_SLIDE,
  MAX_TOTAL_METRICS,
  type SelectedMetric,
} from "@/lib/nre/available-metrics";
import {
  OBJECTIVE_DROPDOWN_OPTIONS,
  objectiveInfoForDetectedLabel,
} from "@/lib/nre/result-type-map";
import { normalizeCampaignName } from "@/lib/nre/objective";
import { buildCampaignMetricBundle } from "@/lib/nre/wizard-campaign-metrics";
import { adSetKey } from "@/lib/nre/ad-sets";
import { allAdSetKeys, activeAdSetKeys, supportsAdSetSlides } from "@/lib/nre/ad-set-slide-preferences";
import { getPreviousMonthComparisonInfo } from "@/lib/nre/previous-month-data-status";
import { useToast } from "@/components/toast";
import { useSiteTheme } from "@/components/site-theme-provider";
import { wizardCopy, wizardObjectiveBadgeText } from "@/lib/wizard-i18n";
import { budgetPacingWarning, buildBudgetCoverPreview, buildBudgetSummary } from "@/lib/nre/budget-pacing";
import type { CsvVerificationResult } from "@/lib/nre/csv-report-reconciliation";
import { pollReportStatus, ReportGenerationPollError } from "@/lib/nre/poll-report-status";
import { usesFullAdWizard } from "@/lib/nre/platform-labels";
import { wizardReportTypePickerLabel } from "@/lib/nre/wizard-report-type-copy";
import {
  coerceLaunchPlatform,
  coerceLaunchReportType,
  isLaunchPlatformEnabled,
  isLaunchReportTypeEnabled,
} from "@/lib/meta-launch-scope";
import type { WizardDataSource } from "@/components/wizard-data-source-panel";
import type {
  AnalyzeStatus,
  ComparisonPreset,
  DateMode,
  DateRangeIso,
  DateSelection,
  DriveView,
  GenerateStatus,
  PreviewKind,
  PreviewStatus,
  RememberedDriveFolder,
  ReportTypeValue,
  ReportUploadWizardProps,
  Step,
  WizardPlatformChoice,
} from "./types";
import type { AdSetGroup } from "@/lib/nre/ad-sets";
import type { ObjectiveInfo } from "@/lib/nre/result-type-map";
import type { ValidationIssue } from "@/lib/nre/validate";
import type { ComparisonReportData, ReportData } from "@/lib/nre/report-data";
import type { HistoricalReportData } from "@/lib/nre/historical-report-data";
import type { DayBreakdownReportData } from "@/lib/nre/day-breakdown-report-data";
import type { CsvDateGuidance } from "@/lib/nre/csv-date-guidance";
import type { MetaCsvExportProfile } from "@/lib/nre/meta-csv-export-profile";
import {
  ADD_FROM_CSV_VISIBLE,
  ADSET_CHIP_CLASS,
  MIN_SELECTED_METRICS,
} from "./constants";
import { normalizeSavedDateSelection } from "./ui/normalize-date-selection";
import {
  buildClientReportShareMessage,
  buildShareReportAbsoluteUrl,
  buildUploadFormData as baseBuildUploadFormData,
  defaultReportTitleFor,
  formatIso as formatIsoDefault,
  formatIsoRange as formatIsoRangeDefault,
  formatSummaryRange as formatSummaryRangeDefault,
} from "./utils";
import {
  readInitialPlatformPickerState,
  saveWizardPlatformChoice,
} from "./platform-storage";
import { defaultWizardImportMethod, readRecentImportMethod, rememberCompletedImportMethod, readClientWizardPreferences, saveClientWizardPreferences } from "./client-wizard-preferences";
import { useWizardReportDesign } from "./use-wizard-report-design";
import type { ReportDesignSelection } from "@/lib/nre/report-design-selection";
import { clearWizardDraft } from "@/lib/nre/wizard-draft";
import { sharePlatformBadge } from "@/lib/nre/platform-reporting";
import { normalizeReportBrandingMode, type ReportBrandingMode } from "@/lib/report-branding";

export function useReportUploadWizard({
  clientId,
  clientName,
  linkedMetaAdAccountId: initialLinkedMetaAdAccountId = null,
  linkedMetaAdAccountName: initialLinkedMetaAdAccountName = null,
  clientTimezone: initialClientTimezone,
  clientCurrency,
  currencySymbol: initialCurrencySymbol,
  hasGoogleDriveConnected: initialHasGoogleDriveConnected,
  initialDriveConnection,
  initialLastDriveFolderId,
  initialLastDriveFolderName,
  hasPreviousMonthData,
  initialPreviousMonthDataUpdatedAt,
  initialPreviousMonthCampaigns = [],
  initialPreviousMonthSelectedCampaigns = null,
  initialPreviousMonthCampaignSpend = {},
  clientTemplate,
  metaConnected = false,
  metaConnectedName = null,
  metaConfigured = false,
  apiSyncEnabled = false,
  googleAdsConfigured = false,
  googleAdsConnected = false,
  tiktokConfigured = false,
  tiktokConnected = false,
  hasGa4Property = false,
  ga4Connected = false,
  showTikTokOption = true,
  clientMonthlyBudget: initialClientMonthlyBudget = null,
  clientShowBudgetPacingOnCover: _clientShowBudgetPacingOnCover = false,
  initialAgencyName = null,
  initialReportBrandingMode = "hidden",
  initialShowAgencyNameOnCover = false,
  userId,
  automationScheduleId,
  automationCadence,
  automationSettings,
  initialReportingTask,
}: ReportUploadWizardProps) {
  const requestedReportingTask=useRef(initialReportingTask).current;
  // Restore a saved setup once; later objective/metric edits remain user-controlled.
  const automationMetricsRestored = useRef(false);
  const [automationReportConfiguration, setAutomationReportConfiguration] = useState<AutomationReportConfiguration | null>(null);
  const [providerStatus,setProviderStatus]=useState({metaConnected,metaConnectedName,googleAdsConnected,tiktokConnected,ga4Connected});
  const [driveConnection, setDriveConnection] = useState<DriveConnectionStatus | undefined>(initialDriveConnection);
  const [driveSwitching, setDriveSwitching] = useState(false);
  const [driveSwitchError, setDriveSwitchError] = useState<string | null>(null);
  const [hasGoogleDriveConnected, setHasGoogleDriveConnected] = useState(initialHasGoogleDriveConnected);
  const [linkedMetaAdAccountId, setLinkedMetaAdAccountId] = useState(initialLinkedMetaAdAccountId);
  const [linkedMetaAdAccountName, setLinkedMetaAdAccountName] = useState(initialLinkedMetaAdAccountName);
  const [selectedApiAdAccountId, setSelectedApiAdAccountId] = useState<string | null>(null);
  const [clientTimezone, setClientTimezone] = useState(initialClientTimezone);
  const { locale } = useSiteTheme();
  const [currencySymbol, setCurrencySymbol] = useState(initialCurrencySymbol);
  const formatIso = (iso: string) => clientCurrency ? formatClientCalendarDate(iso, clientCurrency) : formatIsoDefault(iso);
  const formatIsoRange = (range: { startIso: string; endIso: string }) => clientCurrency ? formatClientCalendarRange(range.startIso, range.endIso, clientCurrency) : formatIsoRangeDefault(range);
  const formatSummaryRange = (range: { startIso: string; endIso: string }) => clientCurrency ? formatClientCalendarRange(range.startIso, range.endIso, clientCurrency) : formatSummaryRangeDefault(range);
  const [budgetSnapshot, setBudgetSnapshot] = useState({ clientId, initial: initialClientMonthlyBudget, value: initialClientMonthlyBudget });
  const clientMonthlyBudget = budgetSnapshot.clientId === clientId && budgetSnapshot.initial === initialClientMonthlyBudget
    ? budgetSnapshot.value : initialClientMonthlyBudget;
  const setClientMonthlyBudget = useCallback((value: number | null) => {
    setBudgetSnapshot({ clientId, initial: initialClientMonthlyBudget, value });
  }, [clientId, initialClientMonthlyBudget]);
  const [wizardKind, setWizardKind] = useState<"ads" | "website">("ads");
  const reportTemplate = useWizardReportDesign(clientId, automationCadence ? automationSettings?.wizardOptions?.reportDesign : undefined);
  function chooseReportDesign(selection: ReportDesignSelection) {
    if (generateStatusRef.current === "loading" || pendingGenerationRef.current) {
      setGenerateMessage("This report is still finishing with its selected template. Retry to check its status before changing the design.");
      return;
    }
    acknowledgePostGenerateEdit();
    reportTemplate.choose(selection);
  }
  const [step, setStepState] = useState<Step>(1);
  // Which steps this session has actually passed through — the Google Ads
  // flow jumps straight from step 1 to step 6 (see dispatchAfterAnalyze),
  // so a plain "s < step" numeric check would wrongly offer steps 2-5 as
  // clickable/completed in the step indicator even though they were never
  // shown. Only grows (a step, once visited, stays "completed" even after
  // navigating back to it and forward again).
  const [visitedSteps, setVisitedSteps] = useState<Set<Step>>(() => new Set([1]));
  const stepRef = useRef<Step>(1);
  /** User confirmed objectives (metrics continue or happy-path restore) — preview/generate use full objective map. */
  const [objectivesLockedForReport, setObjectivesLockedForReport] = useState(false);
  const [uploadSessionRecovery, setUploadSessionRecovery] = useState<string | null>(null);
  const [reanalyzeSessionStatus, setReanalyzeSessionStatus] = useState<"idle" | "loading">("idle");
  const [previewRefreshing, setPreviewRefreshing] = useState(false);
  const [csvVerification, setCsvVerification] = useState<CsvVerificationResult | null>(null);
  const [csvAlignment, setCsvAlignment] = useState({ scope: "", enabled: false });
  const [generatedWithCsvMismatch, setGeneratedWithCsvMismatch] = useState(false);
  const [generatedWithCsvVerifySkipped, setGeneratedWithCsvVerifySkipped] = useState(false);
  const csvAlignAttemptedRef = useRef<string | null>(null);
  const previewDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);
  const generateStatusRef = useRef<GenerateStatus>("idle");

  function invalidateDownstreamFromStep(target: Step) {
    setScheduleSaved(false);
    if (target <= 3) {
      resetGenerateState();
      resetPreviewState();
    }
    // Going back is navigation, not a new import. Source/account changes
    // explicitly reset metrics; recovery navigation must keep user choices.
  }

  /** Every step transition in the wizard goes through this — records the step as visited alongside switching to it. */
  function setStep(s: Step) {
    if(reportSelection&&s===3)s=4;
    const current = stepRef.current;
    if (s < current) invalidateDownstreamFromStep(s);
    showStep(s);
  }

  /** Revisiting a screen alone does not invalidate the report being reviewed. */
  function showStep(s: Step) {
    if (reportSelection && s === 3) s = 4;
    stepRef.current = s;
    setStepState(s);
    setVisitedSteps((prev) => (prev.has(s) ? prev : new Set(prev).add(s)));
  }


  useEffect(() => {
    stepRef.current = step;
  }, [step]);
  const { showToast } = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();

  const savedAgencyNameRef = useRef(initialAgencyName?.trim() || "");
  const savedReportBrandingModeRef = useRef<ReportBrandingMode>(initialReportBrandingMode);
  const savedShowAgencyNameOnCoverRef = useRef(initialShowAgencyNameOnCover);
  const [agencyName, setAgencyName] = useState(() => savedAgencyNameRef.current);
  const [reportBrandingMode, setReportBrandingMode] = useState<ReportBrandingMode>(
    () => initialReportBrandingMode,
  );
  const [reportBrandingError, setReportBrandingError] = useState<string | null>(null);

  const reportBrandingBlocksGenerate =
    reportBrandingMode === "agency" && !agencyName.trim();

  const [platformPickerExpanded, setPlatformPickerExpanded] = useState(true);
  const [hasSavedPlatformPreference, setHasSavedPlatformPreference] = useState(false);
  const [selectedPlatformCard, setSelectedPlatformCard] = useState<"META" | "GOOGLE" | "TIKTOK" | null>("META");

  useLayoutEffect(() => {
    if (automationCadence) return;
    let mounted = true;
    queueMicrotask(() => {
      if (!mounted) return;
      const initial = readInitialPlatformPickerState(showTikTokOption);
      if (!initial.hasSavedPlatformPreference) return;
      setWizardKind(initial.wizardKind);
      setSelectedPlatformCard(initial.selectedPlatformCard);
      setPlatformPickerExpanded(false);
      setHasSavedPlatformPreference(true);
    });
    return () => { mounted = false; };
  }, [showTikTokOption, automationCadence]);

  function rememberPlatformChoice(choice: WizardPlatformChoice) {
    saveWizardPlatformChoice(choice);
    setHasSavedPlatformPreference(true);
    setPlatformPickerExpanded(false);
  }

  function choosePlatform(next: "META" | "GOOGLE" | "TIKTOK") {
    const platformChoice = coerceLaunchPlatform(next);
    setWizardKind("ads");
    setSelectedPlatformCard(platformChoice);
    rememberPlatformChoice(platformChoice);
    setMismatchWarning(false);
    setAnalyzeStatus("idle");
    setAnalyzeErrors([]);
    setAnalyzeMessage(null);
  }

  function chooseWebsitePlatform() {
    if (!isLaunchPlatformEnabled("GA4")) return;
    setWizardKind("website");
    rememberPlatformChoice("GA4");
    setMismatchWarning(false);
    setAnalyzeStatus("idle");
    setAnalyzeErrors([]);
    setAnalyzeMessage(null);
  }
  const initialRememberedFolder: RememberedDriveFolder | null =
    initialLastDriveFolderId && initialLastDriveFolderName
      ? { id: initialLastDriveFolderId, name: initialLastDriveFolderName }
      : null;

  // Step 1 — Upload. selectedPlatformCard is the user's own pre-upload
  // choice (B1's two platform cards) — separate from detectedPlatform
  // (what the CSV's headers actually look like) and platform (the value
  // ultimately sent to the server). A mismatch between the two pauses on
  // step 1 with an inline warning instead of dispatching forward — see
  // handleAnalyze/handleMismatchContinueAnyway/handleMismatchGoBack.
  const [dataSourceMode, setDataSourceMode] = useState<WizardDataSource>(automationCadence ? "api" : defaultWizardImportMethod({apiAvailable:apiSyncEnabled,metaConfigured,metaConnected,adAccountId:initialLinkedMetaAdAccountId}));
  const [hasSavedImportSource, setHasSavedImportSource] = useState(false);
  const [mtdFile, setMtdFile] = useState<File | null>(null);
  /** Parsed CSV cache from /analyze — metrics, preview, and generate reuse this instead of re-uploading. */
  const [uploadSessionId, setUploadSessionId] = useState<string | null>(null);
  const [reportContentBusy,setReportContentBusy] = useState(false);
  const [apiSyncStatus, setApiSyncStatus] = useState<"idle" | "loading" | "error">("idle");
  const [apiSyncError, setApiSyncError] = useState<string | null>(null);
  /** Meta API sync used hybrid merge with Ads Manager CSV — note on generate + share JSON. */
  const [apiSyncHybridImport, setApiSyncHybridImport] = useState(false);
  const [metaAdAccountId, setMetaAdAccountId] = useState<string | null>(null);
  /** Optional Ads Manager CSV for Meta API hybrid merge (Result columns from manual export). */
  const [metaManualReferenceCsvFile, setMetaManualReferenceCsvFile] = useState<File | null>(null);
  const [metaManualReferenceCsvText, setMetaManualReferenceCsvText] = useState<string | null>(null);
  const [metaSyncDiagnostics, setMetaSyncDiagnostics] = useState<
    import("./types").MetaSyncDiagnosticsSummary | null
  >(null);
  const [analyzeStatus, setAnalyzeStatus] = useState<AnalyzeStatus>("idle");
  const [analyzeErrors, setAnalyzeErrors] = useState<ValidationIssue[]>([]);
  const [analyzeMessage, setAnalyzeMessage] = useState<string | null>(null);

  // Previous Month Summary — a small, self-contained state machine
  // independent of the rest of the wizard's step/data/generateStatus
  // machinery: it's offered right where a NO_DATA_ROWS_MESSAGE error would
  // otherwise show (Step 1's analyzeErrors, or Step 5's previewErrors),
  // BEFORE the normal campaign/dates/metrics steps ever run — none of them
  // apply when there's no current-period data to review. See
  // PreviousMonthSummaryOption below and handleGeneratePreviousMonthSummary.
  const [pmsStatus, setPmsStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [pmsError, setPmsError] = useState<string | null>(null);
  const [pmsResult, setPmsResult] = useState<{ reportId: string; downloadUrl: string; shareToken: string | null } | null>(null);
  const [mismatchWarning, setMismatchWarning] = useState(false);
  const [detectedPlatform, setDetectedPlatform] = useState<"META" | "GOOGLE" | "TIKTOK" | null>(null);
  const [platform, setPlatform] = useState<"META" | "GOOGLE" | "TIKTOK">("META");
  const [continueStatus, setContinueStatus] = useState<"idle" | "loading">("idle");

  // Step 2 — Campaigns (populated by /analyze). Always shown in full for
  // Meta uploads — see handleAnalyze and lib/nre/campaigns.ts's
  // resolveCampaignSelection, which the /analyze route calls to decide the
  // pre-checked default (everything, for a first-ever upload; last time's
  // saved selection, for a returning one) without ever skipping the step.
  /** CSV column headers from /analyze — used to recompute metric cards when objective changes. */
  const [metricHeaderProfile, setMetricHeaderProfile] = useState<CsvMetricHeaderProfile | null>(null);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [campaigns, setCampaigns] = useState<string[]>([]);
  const [detailCampaigns, setDetailCampaigns] = useState<string[] | null>(null);
  const [campaignSpend, setCampaignSpend] = useState<Record<string, number>>({});
  const [campaignSpendLabel, setCampaignSpendLabel] = useState("Reporting-period spend");
  const [campaignSpendResolvedKey, setCampaignSpendResolvedKey] = useState("");
  const campaignChoiceOverrides = useRef(new Map<string, boolean>());
  const restoredCampaignSelection = useRef<Set<string> | null>(null);
  const [zeroSpendCampaigns, setZeroSpendCampaigns] = useState<string[]>([]);
  const [selectedCampaigns, setSelectedCampaigns] = useState<Set<string>>(new Set());
  const [campaignSearch, setCampaignSearch] = useState("");
  const [expandedCsvExtras, setExpandedCsvExtras] = useState<Set<string>>(new Set());

  // Optional slide choices are restored per client, never used to filter totals.
  const [adSetGroups, setAdSetGroups] = useState<AdSetGroup[]>([]);
  const [metaCsvExportProfile, setMetaCsvExportProfile] = useState<MetaCsvExportProfile | null>(null);
  const [selectedAdSets, setSelectedAdSets] = useState<Set<string>>(new Set());
  const [newAdSetKeys, setNewAdSetKeys] = useState<Set<string>>(new Set());
  const [expandedCampaigns, setExpandedCampaigns] = useState<Set<string>>(new Set());

  // Step 3 — Objective Confirmation (the permanent objective-detection fix,
  // Meta only — populated by the same /metrics call as Step 4 below, right
  // after Campaign Selection). Keyed by objective.ts's normalizeCampaignName
  // so lookups always agree with what buildReportData itself uses. A
  // campaign present here means the user has SEEN (and possibly corrected)
  // the engine's detection; only entries the user actually touches need to
  // be sent back to the server as an override (see
  // currentCampaignObjectivesPayload) — leaving everything untouched keeps
  // the engine's own true per-campaign detection, not a copy of whatever
  // happened to be pre-filled.
  const [campaignObjectives, setCampaignObjectives] = useState<Map<string, ObjectiveInfo>>(new Map());
  const [touchedObjectiveCampaigns, setTouchedObjectiveCampaigns] = useState<Set<string>>(new Set());
  // Objective Confirmation memory cache, Thing 2 (three-layer objective
  // architecture rebuild) — per-campaign confidence tag from the /metrics
  // response, keyed the same way campaignObjectives is (normalizeCampaignName).
  // Drives the badge under each dropdown: "cached" -> green "Previously
  // confirmed" (this exact client has confirmed this campaign before),
  // "high" -> green "Detected — change if wrong" (real result_type text
  // matched), "medium" -> same green copy (one clean non-leads column signal),
  // "low" -> amber "Detected — confirm lead type" (website vs meta form —
  // the pair agencies most often confuse), "verify" -> red "Confirmation
  // required" (genuinely
  // ambiguous or no real signal at all — see campaignRequiresConfirmation
  // below). Cleared the moment a campaign is touched (see
  // setCampaignObjective) — once the user has picked a value themselves, a
  // badge describing where the PRE-fill came from is no longer meaningful.
  const [campaignObjectiveConfidence, setCampaignObjectiveConfidence] = useState<
    Map<string, "cached" | "high" | "medium" | "low" | "verify">
  >(new Map());
  // Thing 2 — true only for a "verify"-tier campaign: the Continue button on
  // Step 3 is disabled for that campaign until the user picks a value
  // (setCampaignObjective clears this the moment they do, alongside the
  // confidence tag above).
  const [campaignRequiresConfirmation, setCampaignRequiresConfirmation] = useState<Map<string, boolean>>(new Map());
  const [campaignCsvResultTypes, setCampaignCsvResultTypes] = useState<
    Map<string, import("@/lib/nre/campaign-csv-result-type").CampaignCsvResultTypeSummary>
  >(new Map());

  // Step 4 — Metrics, Thing 3 (three-layer objective architecture rebuild):
  // each selected campaign gets its OWN independently-computed metric
  // selection (populated by /metrics right after Campaign Selection, keyed
  // by normalizeCampaignName like campaignObjectives) — never a single
  // shared account-wide list narrowed per campaign, so a campaign whose
  // objective is META FORM LEADS never shows another campaign's WEBSITE
  // LEADS pair. perCampaignAvailablePool is that campaign's own "add a
  // metric" candidates (CSV columns not already selected for it,
  // objective-relevant per Thing 1's stripNeverKeys).
  const [perCampaignMetrics, setPerCampaignMetrics] = useState<Map<string, SelectedMetric[]>>(new Map());
  const [perCampaignAvailablePool, setPerCampaignAvailablePool] = useState<Map<string, SelectedMetric[]>>(new Map());
  const [metricsStatus, setMetricsStatus] = useState<"idle" | "loading" | "error">("idle");
  /** Sorted campaign names the last /metrics fetch used — refetch when selection changes. */
  const [metricsFetchedForSelection, setMetricsFetchedForSelection] = useState<string | null>(null);
  const metricsFetchedKeyRef = useRef<string | null>(null);
  const metricsFetchInFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const resyncChoicesRef = useRef<ScheduledWizardOptions | null>(null);
  const [perCampaignMinWarning, setPerCampaignMinWarning] = useState<string | null>(null);


  // Step 5 — Dates (populated by /analyze)
  const [dateBounds, setDateBounds] = useState<{ minIso: string; maxIso: string } | null>(
    null,
  );
  const [csvDateGuidance, setCsvDateGuidance] = useState<CsvDateGuidance | null>(null);
  const [csvWarningDismissed, setCsvWarningDismissed] = useState(false);
  const [previousMonthHasFile, setPreviousMonthHasFile] = useState(hasPreviousMonthData);
  const [previousMonthUpdatedAt, setPreviousMonthUpdatedAt] = useState(initialPreviousMonthDataUpdatedAt);
  const [previousMonthCampaigns, setPreviousMonthCampaigns] = useState(initialPreviousMonthCampaigns);
  const [previousMonthSelectedCampaigns, setPreviousMonthSelectedCampaigns] = useState<string[] | null>(
    initialPreviousMonthSelectedCampaigns,
  );
  const [previousMonthCampaignSpend, setPreviousMonthCampaignSpend] = useState<Record<string, number>>(
    initialPreviousMonthCampaignSpend,
  );
  const [previousMonthUploading, setPreviousMonthUploading] = useState(false);
  const [includePreviousMonthComparison, setIncludePreviousMonthComparison] = useState(false);

  const previousMonthComparisonReady = useMemo(
    () =>
      getPreviousMonthComparisonInfo(previousMonthHasFile, previousMonthUpdatedAt, clientTimezone).status ===
      "current",
    [previousMonthHasFile, previousMonthUpdatedAt, clientTimezone],
  );
  const [weeklyOptions, setWeeklyOptions] = useState<{
    last7: DateRangeIso;
    prev7: DateRangeIso;
    last14: DateRangeIso;
  } | null>(null);
  const [mtdRange, setMtdRange] = useState<DateRangeIso | null>(null);
  const [dateMode, setDateMode] = useState<DateMode>(automationCadence === "MONTHLY" ? "custom" : "last7");
  const [customStart, setCustomStart] = useState(() => automationCadence === "MONTHLY" ? previousCompleteMonth(new Date(),clientTimezone,automationSettings?.monthsBack).startIso : "");
  const [customEnd, setCustomEnd] = useState(() => automationCadence === "MONTHLY" ? previousCompleteMonth(new Date(),clientTimezone,automationSettings?.monthsBack).endIso : "");
  const [customRangeError, setCustomRangeError] = useState<string | null>(null);
  const [longRangeConfirmed, setLongRangeConfirmed] = useState(false);
  // Fix 8 — Report Type selector, top of the Dates step. Monthly hides the
  // weekly period selector entirely and generates from the full MTD data
  // only. Comparison (A1) hides both the weekly picker AND the MTD Period
  // card, showing its own Period A/B preset picker instead — see
  // fetchPreview/handleGenerate, which branch on this value.
  const [reportType, setReportType] = useState<ReportTypeValue>(requestedReportingTask?.reportType ?? automationSettings?.reportType ?? automationCadence ?? "WEEKLY");
  const [reportSelection,setReportSelection]=useState<MetaReportSelection|null>(requestedReportingTask?.reportSelection ?? null);
  const [reportContentPrepared,setReportContentPrepared]=useState(false);
  function buildUploadFormData(file:File|null,extra:Record<string,unknown>={},id?:string|null){return baseBuildUploadFormData(file,{...extra,reportDesign:platform === "META" ? reportTemplate.selection ?? undefined : undefined,reportSelection:reportSelection??undefined},id);}
  function handleReportSelectionChange(next:MetaReportSelection){
    acknowledgePostGenerateEdit();
    if(!reportSelection){const end=csvReportingCalendar(dataSourceMode==="api"?null:dateBounds,new Date(),clientTimezone).endIso;const start=new Date(end+"T12:00:00Z");start.setUTCDate(start.getUTCDate()-29);setCustomStart(start.toISOString().slice(0,10));setCustomEnd(end);}
    setReportSelection(next);setReportType("WEEKLY");setDateMode("custom");setLongRangeConfirmed(true);
    setUploadSessionId(null);setMtdFile(null);setReportContentPrepared(false);setAnalyzeErrors([]);setAnalyzeStatus("idle");resetPreviewState();resetGenerateState();
    setIncludePreviousMonthComparison(false);
  }
  const clientPrefsHydratedRef = useRef(false);

  // Comparison dates are chosen before upload and preserved across analysis.
  const [dailyExcludedMetricKeys, setDailyExcludedMetricKeys] = useState<string[]>(["cpc_all", "objective_cost"]);
  const [dailyMetricKeys, setDailyMetricKeys] = useState<string[]>([]);
  const [comparisonMetricKeys, setComparisonMetricKeys] = useState<string[]>([]);
  const [comparisonPreset, setComparisonPreset] = useState<ComparisonPreset>("thisWeek");
  const [comparisonPeriodA, setComparisonPeriodA] = useState<DateRangeIso | null>(() => comparisonPresetPeriods("thisWeek", new Date(), clientTimezone).periodA);
  const [comparisonPeriodB, setComparisonPeriodB] = useState<DateRangeIso | null>(() => comparisonPresetPeriods("thisWeek", new Date(), clientTimezone).periodB);
  const [historicalMonthCount, setHistoricalMonthCount] = useState(3);
  const [monthComparisonOptions, setMonthComparisonOptions] = useState<{ periodA: DateRangeIso; periodB: DateRangeIso } | null>(null);
  const [monthComparisonCoverage, setMonthComparisonCoverage] = useState<{
    valid: boolean;
    error?: string;
    warning?: string;
    periodBUsesSupplemental?: boolean;
  } | null>(null);
  const [dailyRange, setDailyRange] = useState<DateRangeIso | null>(null);
  const [hasAdLevelCsv, setHasAdLevelCsv] = useState(false);

  // Step 6 — Preview. Comparison reports populate comparisonData instead of
  // data — previewKind (set alongside both in applyPreviewResult) is what
  // the step === 6 JSX actually branches on.
  const [previewStatus, setPreviewStatus] = useState<PreviewStatus>("idle");
  const [previewErrors, setPreviewErrors] = useState<ValidationIssue[]>([]);
  const [previewMessage, setPreviewMessage] = useState<string | null>(null);
  const [previewKind, setPreviewKind] = useState<PreviewKind>("normal");
  const [data, setData] = useState<ReportData | null>(null);
  const [comparisonData, setComparisonData] = useState<ComparisonReportData | null>(null);
  const [historicalData, setHistoricalData] = useState<HistoricalReportData | null>(null);
  const [dayBreakdownData, setDayBreakdownData] = useState<DayBreakdownReportData | null>(null);
  const [showBudgetOnCover, setShowBudgetOnCover] = useState(automationSettings?.showBudget ?? false);
  const [budgetToggleSaving, setBudgetToggleSaving] = useState(false);

  // Step 6 — Generate (same screen as Preview above, see the step === 6 JSX block)
  const [generateStatus, setGenerateStatus] = useState<GenerateStatus>("idle");
  const [generateMessage, setGenerateMessage] = useState<string | null>(null);
  const pendingGenerationRef = useRef<{ reportId: string; shareToken: string | null; config: AutomationReportConfiguration | null; mismatch: boolean; skipped: boolean } | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [shareToken, setShareToken] = useState<string | null>(null);
  // "Save to Google Drive" — an explicit, per-report action the user takes
  // right here on the download screen (see handleSaveToDrive below), not
  // anything the generate request itself touches. rememberedFolder mirrors
  // Client.lastDriveFolderId/Name — seeded from the server, then kept in
  // sync locally after every successful save so "Saving to: X ✓" updates
  // immediately without a page reload.
  const [rememberedFolder, setRememberedFolder] = useState<RememberedDriveFolder | null>(initialRememberedFolder);
  const [driveView, setDriveView] = useState<DriveView>("collapsed");
  const driveOptions = useDriveOptions(reportId);
  const [driveSaving, setDriveSaving] = useState(false);
  const [driveProgress, setDriveProgress] = useState(0);
  const [generationProgress, setGenerationProgress] = useState(0);
  const [driveFolderLinkInput, setDriveFolderLinkInput] = useState("");
  // Free-typed, optional — there's no Drive API call to resolve the
  // folder's real name (see lib/google-drive.ts's file header for why),
  // so the user names it themselves. Blank is fine; the server applies
  // DEFAULT_DRIVE_FOLDER_NAME ("Drive Folder") if they skip it.
  const [driveFolderNameInput, setDriveFolderNameInput] = useState("");
  const [driveLinkFormatError, setDriveLinkFormatError] = useState<string | null>(null);
  const [driveSaveUrl, setDriveSaveUrl] = useState<string | null>(null);
  const [driveSaveError, setDriveSaveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [clientShareMessageCopied, setClientShareMessageCopied] = useState(false);
  const [shareLinkCopied, setShareLinkCopied] = useState(false);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const shareCopyInFlightRef = useRef(false);
  const clientMessageCopyInFlightRef = useRef(false);

  const resumeReportId = automationCadence ? null : searchParams.get("resumeReport");
  const [recoveredReport, setRecoveredReport] = useState<ReturnType<typeof recoveredWizardReport>>(null);
  const [resumeBootstrapping, setResumeBootstrapping] = useState(() => !!resumeReportId);
  const [scheduleSaved,setScheduleSaved] = useState(false);
  const [pendingLeaveHref, setPendingLeaveHref] = useState<string | null>(null);
  const wizardLeaveConfirmed = useRef(false);

  /** After a successful generate, any config edit should bring the Generate CTA back. */
  function acknowledgePostGenerateEdit() {
    if (generateStatusRef.current !== "done") return;
    window.history.replaceState(window.history.state, "", wizardReportResumeUrl(window.location.href, null));
    resetGenerateState();
    clearWizardGenerateSnapshot(clientId);
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    let mounted = true;
    let controller: AbortController | null = null;
    const refreshMonthlyBudget = () => {
      controller?.abort();
      controller = new AbortController();
      const request = controller;
      void fetchWithTimeout(`/api/clients/${clientId}`, { signal: request.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (!mounted || request.signal.aborted || !json?.client) return;
          const next = json.client.monthlyBudget;
          setClientMonthlyBudget(typeof next === "number" && next > 0 ? next : null);
          setLinkedMetaAdAccountId(json.client.metaAdAccountId ?? null);
          setLinkedMetaAdAccountName(json.client.metaAdAccountName ?? null);
          setRememberedFolder(json.client.lastDriveFolderId ? {id:json.client.lastDriveFolderId,name:json.client.lastDriveFolderName || "Drive Folder"} : null);
        })
        .catch(() => {
          /* offline */
        });
    };
    window.addEventListener("focus", refreshMonthlyBudget);
    return () => {
      mounted = false;
      controller?.abort();
      window.removeEventListener("focus", refreshMonthlyBudget);
    };
  }, [clientId, setClientMonthlyBudget]);

  // Initial task defaults read the current account calendar once. Later API
  // timezone synchronization must not reset the user's chosen report/date range.
  const preferenceCalendar = useEffectEvent((type: ReportTypeValue | undefined) => ({
    end: reportCalendarYesterday(new Date(), clientTimezone),
    month: type === "MONTHLY" ? previousCompleteMonth(new Date(), clientTimezone) : null,
    months: type === "HISTORICAL" ? historicalPeriods(3, undefined, false, new Date(), clientTimezone) : null,
  }));

  useEffect(() => {
    clientPrefsHydratedRef.current = false;
    // Connection state can settle after the completed report has been restored.
    // Applying new-import defaults then would silently change its type to Weekly.
    if (automationCadence || resumeReportId) return;
    const prefs = readClientWizardPreferences(clientId);
    // Explicit Reporting Desk preparation overrides fresh defaults, not resumed reports.
    const requested=requestedReportingTask;
    setReportSelection(requested?.reportSelection ?? null);
    setReportType(requested?.reportType ?? "WEEKLY");
    setHistoricalMonthCount(requested?.reportType === "HISTORICAL"?3:1);
    const content=!!requested?.reportSelection;
    const { end, month, months } = preferenceCalendar(requested?.reportType);
    const daily=requested?.reportType === "DAY_BREAKDOWN";
    setDateMode(content||month||months||daily?"custom":"last7");
    setCustomStart(month?.startIso??months?.[0].startIso??(daily?end:content?new Date(Date.parse(end+"T12:00Z")-29*86400000).toISOString().slice(0,10):""));
    setCustomEnd(month?.endIso??months?.[months.length-1].endIso??(content||daily?end:""));
    if (prefs) {
      if (typeof prefs.showBudgetOnCover === "boolean") {
        setShowBudgetOnCover(prefs.showBudgetOnCover);
      }
    }
    // Recent completed usage takes precedence over a different client's old choice.
    const recentMode = readRecentImportMethod(userId, apiSyncEnabled);
    const source = recentMode ?? (prefs?.dataSourceMode === "api" && !apiSyncEnabled ? "csv" : prefs?.dataSourceMode) ?? defaultWizardImportMethod({apiAvailable:apiSyncEnabled,metaConfigured,metaConnected,adAccountId:initialLinkedMetaAdAccountId});
    setDataSourceMode(source);
    setHasSavedImportSource(recentMode !== null || !!prefs?.dataSourceMode);
    // Do not persist the initial defaults before restored state has committed.
    // This also keeps Strict Mode's second effect pass from overwriting the saved choice.
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) clientPrefsHydratedRef.current = true; });
    return () => { cancelled = true; clientPrefsHydratedRef.current = false; };
  }, [clientId, userId, apiSyncEnabled, automationCadence, metaConfigured, metaConnected, initialLinkedMetaAdAccountId, requestedReportingTask, resumeReportId]);

  useEffect(() => {
    if (!clientPrefsHydratedRef.current) return;
    saveClientWizardPreferences(clientId, {
      reportType,
      reportSelection,
      historicalMonthCount,
      dateMode,
      customStart: dateMode === "custom" ? customStart : undefined,
      customEnd: dateMode === "custom" ? customEnd : undefined,
      showBudgetOnCover,
      dataSourceMode,
    });
  }, [
    clientId,
    reportType,
    reportSelection,
    historicalMonthCount,
    dateMode,
    customStart,
    customEnd,
    showBudgetOnCover,
    dataSourceMode,
  ]);

  /** Report Type card's onSelect — also swaps the Report Title default text, unless the user has already typed their own. */
  function handleReportTypeChange(next: ReportTypeValue, options?: { initializeDates?: boolean }) {
    acknowledgePostGenerateEdit();
    const reportTypeChoice = isLaunchReportTypeEnabled(next) ? next : coerceLaunchReportType(next);
    if(reportSelection){setLongRangeConfirmed(false);setReportSelection(null);setUploadSessionId(null);setMtdFile(null);setReportContentPrepared(false);resetPreviewState();resetGenerateState();}
    setReportType(reportTypeChoice);
    // Month controls supply exact dates/count themselves. Do not replace their
    // one-month choice with every month found in an already uploaded CSV.
    if (options?.initializeDates === false) {
      setCsvWarningDismissed(false);
      return;
    }
    setDateMode("last7");
    setCustomStart("");
    setCustomEnd("");
    if (next === "DAY_BREAKDOWN" && isLaunchReportTypeEnabled(next)) {
      setDateMode("custom");
      const yesterday = csvReportingCalendar(dataSourceMode === "api" && step === 1 ? null : dateBounds, new Date(), clientTimezone).endIso;
      setCustomStart(yesterday); setCustomEnd(yesterday);
    }
    if (next === "MONTHLY") {
      const selection = dateBounds && dataSourceMode !== "api"
        ? monthlySelectionFromBounds(dateBounds, new Date(), clientTimezone)
        : { count: 1, ...previousCompleteMonth(new Date(), clientTimezone) };
      setReportType(selection.count > 1 ? "HISTORICAL" : "MONTHLY");
      setHistoricalMonthCount(selection.count);
      setDateMode("custom"); setCustomStart(selection.startIso); setCustomEnd(selection.endIso);
    }
    setCsvWarningDismissed(false);
  }

  function currentDateSelection(): DateSelection {
    if (dateMode === "custom") return { mode: "custom", customStart, customEnd };
    return { mode: dateMode };
  }

  function currentWeeklyRangeIso(): DateRangeIso | null {
    if (dateMode === "custom") {
      return customStart && customEnd ? { startIso: customStart, endIso: customEnd } : null;
    }
    if (!weeklyOptions) return null;
    if (dateMode === "prev7") return weeklyOptions.prev7;
    if (dateMode === "last14") return weeklyOptions.last14;
    return weeklyOptions.last7;
  }

  function customSpanDays(): number | null {
    if (!customStart || !customEnd) return null;
    const startTs = Date.parse(customStart + "T00:00:00Z");
    const endTs = Date.parse(customEnd + "T00:00:00Z");
    if (Number.isNaN(startTs) || Number.isNaN(endTs)) return null;
    return Math.round((endTs - startTs) / (24 * 60 * 60 * 1000)) + 1;
  }

  function editDateMode(mode: DateMode) {
    acknowledgePostGenerateEdit();
    setDateMode(mode);
  }

  function editCustomStart(iso: string) {
    acknowledgePostGenerateEdit();
    setCustomStart(iso);
    setLongRangeConfirmed(false);
    setCustomRangeError(null);
  }

  function editCustomEnd(iso: string) {
    acknowledgePostGenerateEdit();
    setCustomEnd(iso);
    setLongRangeConfirmed(false);
    setCustomRangeError(null);
  }

  function editHistoricalMonthCount(count: number) {
    acknowledgePostGenerateEdit();
    setHistoricalMonthCount(count);
  }

  /** Comparison Report's preset pill onSelect (A1) — This week/This month presets recompute Period A/B from the server-provided options; Custom just switches to the date-picker view, leaving whatever dates are already there. */
  function handleComparisonPresetSelect(preset: ComparisonPreset) {
    acknowledgePostGenerateEdit();
    setComparisonPreset(preset === "thisMonth" ? "custom" : preset);
    if (preset !== "custom" && preset !== "thisMonth") {
      const periods = comparisonPresetPeriods(preset, csvReportingCalendar(dataSourceMode === "api" && step === 1 ? null : dateBounds, new Date(), clientTimezone).now, clientTimezone);
      setComparisonPeriodA(periods.periodA);
      setComparisonPeriodB(periods.periodB);
    }
  }

  function updateComparisonPeriodA(field: "startIso" | "endIso", value: string) {
    acknowledgePostGenerateEdit();
    setComparisonPeriodA((prev) => ({ startIso: prev?.startIso ?? "", endIso: prev?.endIso ?? "", [field]: value }));
  }

  function updateComparisonPeriodB(field: "startIso" | "endIso", value: string) {
    acknowledgePostGenerateEdit();
    setComparisonPeriodB((prev) => ({ startIso: prev?.startIso ?? "", endIso: prev?.endIso ?? "", [field]: value }));
  }

  async function saveSelection(payload: {
    campaigns?: string[];
    selectedCampaigns?: string[];
    dateSelection?: DateSelection;
    selectedAdSets?: string[];
    uploadSessionId?: string;
  }) {
    try {
      const response = await fetch(`/api/clients/${clientId}/reports/selection`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error("Selection preference save failed");
    } catch {
      showToast("Your report choices are kept for this session, but could not be saved for next time.", "error");
    }
  }

  function resetPreviewState() {
    previewAbortRef.current?.abort();
    setPreviewStatus("idle");
    setPreviewErrors([]);
    setPreviewMessage(null);
    setPreviewKind("normal");
    setData(null);
    setComparisonData(null);
    setHistoricalData(null);
    setDayBreakdownData(null);
    setPreviewRefreshing(false);
  }

  function resetMetricsState() {
    resyncChoicesRef.current = null;
    setComparisonMetricKeys([]);
    setDailyMetricKeys([]);
    setDailyExcludedMetricKeys(["cpc_all", "objective_cost"]);
    metricsFetchedKeyRef.current = null;
    metricsFetchInFlightRef.current = null;
    setMetricsFetchedForSelection(null);
    setMetricsStatus("idle");
    setPerCampaignMetrics(new Map());
    setPerCampaignAvailablePool(new Map());
    setCampaignObjectives(new Map());
    setCampaignObjectiveConfidence(new Map());
    setCampaignRequiresConfirmation(new Map());
    setTouchedObjectiveCampaigns(new Set());
    setPerCampaignMinWarning(null);
    setExpandedCsvExtras(new Set());
    setObjectivesLockedForReport(false);
  }

  /** Resets everything the Preview/Generate/Download screen (step 6) owns — shared by every place a fresh preview or a full wizard reset needs to guarantee no stale generate/Drive state survives. */
  function resetGenerateState() {
    pendingGenerationRef.current = null;
    setRecoveredReport(null);
    setGenerateStatus("idle");
    setGenerateMessage(null);
    setReportId(null);
    setDownloadUrl(null);
    setShareToken(null);
    driveOptions.reset();
    setDriveView("collapsed");
    setDriveSaving(false);
    setDriveFolderLinkInput("");
    setDriveFolderNameInput("");
    setDriveLinkFormatError(null);
    setDriveSaveUrl(null);
    setDriveSaveError(null);
    setCopied(false);
    setPublishedAt(null);
    setGeneratedAt(null);
    setShareLinkCopied(false);
    setClientShareMessageCopied(false);
    setGeneratedWithCsvMismatch(false);
    setGeneratedWithCsvVerifySkipped(false);
  }

  useEffect(() => {
    generateStatusRef.current = generateStatus;
  }, [generateStatus]);

  function buildGenerateSnapshot(
    core: Pick<WizardGenerateSnapshot, "reportId" | "downloadUrl" | "shareToken">,
    extras?: Partial<
      Pick<WizardGenerateSnapshot, "driveView" | "driveSaveUrl" | "rememberedFolder" | "publishedAt" | "automationReportConfiguration">
    >,
  ): WizardGenerateSnapshot {
    return {
      version: 1,
      ...core,
      automationReportConfiguration: extras && "automationReportConfiguration" in extras
        ? extras.automationReportConfiguration ?? null : automationReportConfiguration,
      uploadSessionId: dataSourceMode === "api" ? uploadSessionId : null,
      dataSourceMode,
      platform,
      reportType,
      reportSelection,
      reportDesign: reportTemplate.selection ?? undefined,
      historicalMonthCount,
      dateMode,
      customStart,
      customEnd,
      dateBounds,
      weeklyOptions,
      mtdRange,
      monthComparisonOptions,
      comparisonPreset, comparisonMetricKeys, dailyMetricKeys, dailyExcludedMetricKeys, csvHeaders, metricHeaderProfile,
      comparisonPeriodA,
      comparisonPeriodB,
      previewKind,
      previewStatus,
      data,
      comparisonData,
      historicalData,
      dayBreakdownData,
      selectedCampaigns: Array.from(selectedCampaigns),
      driveView: extras?.driveView ?? driveView,
      driveSaveUrl: extras?.driveSaveUrl ?? driveSaveUrl,
      rememberedFolder: extras?.rememberedFolder ?? rememberedFolder,
      publishedAt: extras?.publishedAt ?? publishedAt,
    };
  }

  function applyGenerateSnapshot(snapshot: WizardGenerateSnapshot) {
    setAutomationReportConfiguration(snapshot.automationReportConfiguration ?? null);
    if (snapshot.reportDesign) reportTemplate.choose(snapshot.reportDesign);
    setReportId(snapshot.reportId);
    if (snapshot.uploadSessionId) setUploadSessionId(snapshot.uploadSessionId);
    if (snapshot.dataSourceMode) setDataSourceMode(snapshot.dataSourceMode);
    setComparisonMetricKeys(snapshot.comparisonMetricKeys ?? []);
    setDailyMetricKeys(snapshot.dailyMetricKeys ?? []);
    setDailyExcludedMetricKeys(snapshot.dailyExcludedMetricKeys ?? []);
    if (snapshot.csvHeaders) setCsvHeaders(snapshot.csvHeaders);
    setMetricHeaderProfile(snapshot.metricHeaderProfile ?? null);
    setDownloadUrl(snapshot.downloadUrl);
    setShareToken(snapshot.shareToken);
    setPlatform(coerceLaunchPlatform(snapshot.platform));
    setReportType(coerceLaunchReportType(snapshot.reportType));
    setReportSelection(snapshot.reportSelection??null);
    setReportContentPrepared(!!snapshot.data?.metaContent);
    setDateMode(snapshot.dateMode);
    setCustomStart(snapshot.customStart);
    setCustomEnd(snapshot.customEnd);
    setDateBounds(snapshot.dateBounds);
    setWeeklyOptions(snapshot.weeklyOptions);
    setMtdRange(snapshot.mtdRange);
    setMonthComparisonOptions(snapshot.monthComparisonOptions);
    setComparisonPreset(snapshot.comparisonPreset === "thisMonth" ? "custom" : snapshot.comparisonPreset);
    setComparisonPeriodA(snapshot.comparisonPeriodA);
    setComparisonPeriodB(snapshot.comparisonPeriodB);
    setHistoricalMonthCount(snapshot.historicalMonthCount ?? 4);
    setPreviewKind(snapshot.previewKind);
    setPreviewStatus(snapshot.previewStatus);
    setData(snapshot.data);
    setComparisonData(snapshot.comparisonData);
    setHistoricalData(snapshot.historicalData ?? null);
    setDayBreakdownData(snapshot.dayBreakdownData ?? null);
    restoredCampaignSelection.current = new Set(snapshot.selectedCampaigns);
    setSelectedCampaigns(new Set(snapshot.selectedCampaigns));
    setCampaigns(snapshot.selectedCampaigns);
    setDriveView(snapshot.driveView);
    setDriveSaveUrl(snapshot.driveSaveUrl);
    setRememberedFolder(snapshot.rememberedFolder);
    setPublishedAt(snapshot.publishedAt ?? null);
    setGenerateStatus("done");
    setGenerateMessage(null);
  }

  function persistGenerateSnapshot(
    core: Pick<WizardGenerateSnapshot, "reportId" | "downloadUrl" | "shareToken">,
    extras?: Partial<
      Pick<WizardGenerateSnapshot, "driveView" | "driveSaveUrl" | "rememberedFolder" | "publishedAt" | "automationReportConfiguration">
    >,
  ) {
    if (recoveredReport && reportId === core.reportId) return;
    saveWizardGenerateSnapshot(clientId, buildGenerateSnapshot(core, extras));
    if (!automationCadence)
      window.history.replaceState(window.history.state, "", wizardReportResumeUrl(window.location.href, core.reportId));
  }

  // Restoration reads the latest wizard context without rerunning whenever
  // its snapshot/persistence callbacks change during ordinary form edits.
  const restoreGeneratedReport = useEffectEvent(async (id: string, signal: AbortSignal) => {
    const snapshot = loadWizardGenerateSnapshot(clientId, id);
    if (snapshot) {
      setRecoveredReport(null);
      // Saved options can outlive a link change. Never restore a revoked link from session storage.
      let currentToken: string | null = null;
      try {
        const result = await fetchWithTimeout(`/api/reports/${encodeURIComponent(id)}/status`, {signal, cache:"no-store"});
        if (result.ok) currentToken = (await result.json()).shareToken ?? null;
      } catch { /* Keep owner options available offline without exposing a stale URL. */ }
      if (signal.aborted) return;
      applyGenerateSnapshot({...snapshot, shareToken: currentToken});
      setStepState(4);
      setVisitedSteps(new Set([1, 2, 3, 4]));
      setResumeBootstrapping(false);
      return;
    }

    try {
      const res = await fetchWithTimeout(`/api/clients/${clientId}/reports/${id}`, { signal });
      const json = await res.json().catch(() => null);
      if (signal.aborted) return;
      const recovered = recoveredWizardReport(json?.share ?? json?.resume);
      if (!res.ok || !json?.ok || json.reportStatus !== "COMPLETE" || !recovered) {
        showToast("Could not restore the generate screen. Your report is in history.", "error");
        router.replace(`/clients/${clientId}/reports`);
        setResumeBootstrapping(false);
        return;
      }

      // Do not overwrite a different report's saved setup with current form defaults.
      setRecoveredReport(recovered);
      setReportType(recovered.reportType);
      setReportSelection(null);
      setAutomationReportConfiguration(null);
      setReportId(id);
      setDownloadUrl(`/api/reports/${id}/download`);
      setShareToken(json.shareToken ?? null);
      setPublishedAt(json.publishedAt ?? null);
      setGenerateStatus("done");
      setGenerateMessage(null);
      setStepState(4);
      setVisitedSteps(new Set([1, 2, 3, 4]));
      setResumeBootstrapping(false);
      showToast("Report links restored. The original import settings are unavailable.");
    } catch {
      if (signal.aborted) return;
      showToast("Could not restore the generate screen. Your report is in history.", "error");
      router.replace(`/clients/${clientId}/reports`);
      setResumeBootstrapping(false);
    }
  });

  // Return from "Review before sharing" — restore browser storage after
  // hydration, with cancellation on navigation and a bounded network fallback.
  useLayoutEffect(() => {
    if (!resumeReportId) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void restoreGeneratedReport(resumeReportId, controller.signal);
    });
    return () => controller.abort();
  }, [clientId, resumeReportId]);

  const viewId = searchParams.get("view");
  const setupOwnerKey = userId ? setupKey(userId,clientId) : "";
  const allowSetup = !!setupOwnerKey && !automationCadence && !resumeReportId && !requestedReportingTask;
  const [candidate, setCandidate] = useState<WizardSetup | null>(null);
  const [activeSetup, setActiveSetup] = useState<WizardSetup | null>(null);
  const [setupMessage, setSetupMessage] = useState("");
  const [setupNotice, setSetupNotice] = useState("");
  const [missingChoices, setMissingChoices] = useState(false);
  const [metricNotice, setMetricNotice] = useState("");
  const freshLabels = useRef<Record<string,string>>({});
  const pendingView = useRef<{keys:string[]|null; goals:Map<string,string>} | null>(null);

  useEffect(() => {
    if (!allowSetup) return;
    let live = true;
    queueMicrotask(() => {
      if (!live) return;
      try {
        const value = viewId
          ? readSetup(sessionStorage,viewKey(clientId,viewId),clientId,true)
          : readSetup(localStorage,setupOwnerKey,clientId,false);
        setCandidate(value);
        if (!value && viewId) setSetupMessage("The dashboard selection expired. Return to Meta Ads to create a new view, or start fresh here.");
      } catch { setSetupMessage("Browser storage is unavailable. You can still create a report."); }
    });
    return () => { live = false; };
  }, [allowSetup,setupOwnerKey,clientId,viewId]);

  function saveSetup() {
    const period = reportType === "COMPARISON" ? comparisonPeriodA : currentWeeklyRangeIso() ?? dailyRange ?? mtdRange;
    if (!period || !selectedCampaigns.size || !setupOwnerKey || platform !== "META") {
      setSetupMessage("Select a valid reporting period and at least one campaign first.");
      return;
    }
    const ids = new Map(Object.entries(freshLabels.current).map(([id,name])=>[name,id]));
    const account = dataSourceMode === "api" ? normalizeMetaAccountId(metaAdAccountId) : null;
    if (dataSourceMode === "api" && (!account || [...selectedCampaigns].some(name => !ids.has(name)))) {
      setSetupMessage("Refresh Meta Ads before saving. This import could not confirm all campaign IDs.");
      return;
    }
    try {
      const setup: WizardSetup = {
        version:1, clientId, account, timezone:clientTimezone, currency:clientCurrency,
        source:dataSourceMode, savedAt:Date.now(), period, months:historicalMonthCount,
        anchorToSelection: activeSetup?.anchorToSelection,
        reportType, compare:reportType === "COMPARISON" ? comparisonPeriodB : null,
        layout:reportSelection, previous:includePreviousMonthComparison, showBudget:showBudgetOnCover,
        campaigns:[...selectedCampaigns].map(name=>({name,id:account ? ids.get(name)! : null})),
        options:{
          reportDesign:reportTemplate.selection ?? undefined,
          selectedAdSets:supportsAdSetSlides(reportType) ? activeAdSetKeys(adSetGroups,selectedAdSets,selectedCampaigns) : [],
          campaignObjectives:Object.fromEntries([...campaignObjectives].map(([key,value]) =>
            [key,{resultLabel:value.resultLabel,costLabel:value.costLabel}])),
          campaignMetricOverrides:currentCampaignMetricOverridesPayload(),
          dailyMetricKeys,dailyExcludedMetricKeys,comparisonMetricKeys,csvAlignResults,
        },
      };
      storeSetup(localStorage,setupOwnerKey,setup);
      setCandidate(setup);
      setSetupMessage("Setup saved on this device for 7 days. Reopen New report for this client to resume. No upload or performance figures saved.");
    } catch {
      setSetupMessage("Could not save these choices. Check your dates and browser storage before leaving.");
    }
  }

  function discardSetup() {
    try {
      if (candidate?.dashboard && viewId) sessionStorage.removeItem(viewKey(clientId,viewId));
      else if (setupOwnerKey) localStorage.removeItem(setupOwnerKey);
      setCandidate(null);
      setSetupMessage("");
    } catch { setSetupMessage("Could not clear saved choices from this device."); }
  }

  function useCandidate() {
    if (!candidate || !allowSetup || step !== 1) return;
    const issue = setupMismatch(candidate,{account:linkedMetaAdAccountId,timezone:clientTimezone,currency:clientCurrency,source:candidate.source});
    if (issue || (candidate.source === "api" && !apiSyncEnabled)) {
      setSetupMessage((issue || "Meta import is unavailable.") + " Check the connection or start fresh.");
      return;
    }
    clearImportedWizardData();
    setMtdFile(null);
    setActiveSetup(candidate);
    setHasSavedImportSource(true);
    setDataSourceMode(candidate.source);
    setSelectedPlatformCard("META");
    setPlatform("META");
    setReportType(candidate.reportType);
    setReportSelection(candidate.layout);
    setHistoricalMonthCount(candidate.months);
    setDateMode("custom");
    setCustomStart(candidate.period.startIso);
    setCustomEnd(candidate.period.endIso);
    setLongRangeConfirmed(false);
    if (candidate.compare) {
      setComparisonPreset("custom");
      setComparisonPeriodA(candidate.period);
      setComparisonPeriodB(candidate.compare);
    }
    setShowBudgetOnCover(candidate.showBudget);
    setIncludePreviousMonthComparison(candidate.previous);
    if (candidate.options.reportDesign) reportTemplate.choose(candidate.options.reportDesign);
    setDailyMetricKeys(candidate.options.dailyMetricKeys ?? []);
    if (candidate.options.dailyExcludedMetricKeys) setDailyExcludedMetricKeys(candidate.options.dailyExcludedMetricKeys);
    setComparisonMetricKeys(candidate.options.comparisonMetricKeys ?? []);
    setSetupMessage("");
    setMetricNotice("");
    setSetupNotice("");
    setMissingChoices(false);
  }

  function restoreFromImport(names: string[], allowedAdSets: Set<string>, labels: Record<string,string>) {
    if (!activeSetup) return;
    const {matches,missing,renamed} = matchCampaigns(activeSetup,names,labels);
    const selected = new Set(matches.keys());
    restoredCampaignSelection.current = selected;
    campaignChoiceOverrides.current = new Map(names.map(name => [name,selected.has(name)]));
    setSelectedCampaigns(selected);
    const saved = activeSetup.options;
    const kept = saved.selectedAdSets.filter(key=>allowedAdSets.has(key));
    setSelectedAdSets(new Set(kept));
    setDailyMetricKeys(saved.dailyMetricKeys ?? []);
    if (saved.dailyExcludedMetricKeys) setDailyExcludedMetricKeys(saved.dailyExcludedMetricKeys);
    setComparisonMetricKeys(saved.comparisonMetricKeys ?? []);
    const goals = new Map<string,string>();
    const metrics: Record<string,string[]> = Object.create(null);
    const objectives: NonNullable<ScheduledWizardOptions["campaignObjectives"]> = Object.create(null);
    for (const [name, row] of matches) {
      const fresh=normalizeCampaignName(name), before=normalizeCampaignName(row.name);
      if (row.objective) goals.set(fresh,row.objective);
      if (saved.campaignObjectives && Object.hasOwn(saved.campaignObjectives,before))
        objectives[fresh] = saved.campaignObjectives[before];
      if (saved.campaignMetricOverrides && Object.hasOwn(saved.campaignMetricOverrides,before))
        metrics[fresh] = saved.campaignMetricOverrides[before];
    }
    pendingView.current = activeSetup.dashboard ? {keys:activeSetup.dashboard.metrics,goals} : null;
    resyncChoicesRef.current = {...saved,campaignObjectives:objectives,campaignMetricOverrides:metrics};
    const issues = [
      missing.length && ("Missing campaigns: " + missing.slice(0,4).join(", ") + (missing.length>4 ? "…" : "") + "."),
      renamed.length && ("Campaigns renamed: " + renamed.slice(0,4).join(", ") + "."),
      kept.length !== saved.selectedAdSets.length && "Some ad sets are unavailable.",
      activeSetup.source === "csv" && "CSV choices matched by campaign name. Confirm the file belongs to this account.",
    ].filter(Boolean).join(" ");
    setMissingChoices(!!issues);
    setSetupNotice(selected.size + " of " + activeSetup.campaigns.length + " campaigns matched. " + issues);
    setMetricNotice(saved.csvAlignResults ? "Check CSV result alignment again before generation." : "");
    setSetupMessage("");
  }

  // Never restore the old session draft, which could contain a stale upload ID.
  useEffect(() => { clearWizardDraft(clientId); }, [clientId]);

  const accountBrandingSnapshotRef = useRef(
    `${initialReportBrandingMode}|${initialAgencyName?.trim() ?? ""}`,
  );

  useEffect(() => {
    let active = true;
    let revision = 0;
    const refreshAccountBranding = (event: Event) => {
      const requestRevision = ++revision;
      // Handle connection updates in place: route refresh can remount an active wizard.
      if (event.type === "nextreport:connections-changed") event.preventDefault();
      void fetch(`/api/account?clientId=${encodeURIComponent(clientId)}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (!json || !active || requestRevision !== revision) return;
          setHasGoogleDriveConnected(json.driveConnection?.connected ?? json.googleDriveEnabled === true);
          if (json.driveConnection) setDriveConnection(json.driveConnection);
          if(json.providerStatus) setProviderStatus(json.providerStatus);
          const name = typeof json.agencyName === "string" ? json.agencyName.trim() : "";
          const mode = normalizeReportBrandingMode(json.reportBrandingMode);
          const snapshot = `${mode}|${name}`;
          const changed = snapshot !== accountBrandingSnapshotRef.current;
          savedAgencyNameRef.current = name;
          savedReportBrandingModeRef.current = mode;
          savedShowAgencyNameOnCoverRef.current = json.showAgencyNameOnCover ?? true;
          setAgencyName(name);
          setReportBrandingMode(mode);
          setReportBrandingError(null);
          if (changed) {
            accountBrandingSnapshotRef.current = snapshot;
            if (document.visibilityState === "visible") {
              showToast("Branding updated from account settings.");
            }
          }
        })
        .catch(() => undefined);
    };

    refreshAccountBranding(new Event("mount"));
    window.addEventListener("nextreport:connections-changed", refreshAccountBranding);
    window.addEventListener("focus", refreshAccountBranding);
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshAccountBranding(new Event("visibilitychange"));
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      revision++;
      window.removeEventListener("nextreport:connections-changed", refreshAccountBranding);
      window.removeEventListener("focus", refreshAccountBranding);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [showToast, clientId]);

  async function handleUseSharedDrive() {
    setDriveSwitching(true);
    setDriveSwitchError(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/connections/google-drive`, { method: "DELETE" });
      if (!res.ok) throw new Error("Could not switch to your default Drive account. Please retry.");
      // Removing an override also clears its folder on the server. Preserve the
      // generated report and wizard, but never reuse another Drive's folder.
      setRememberedFolder(null);
      setDriveSaveUrl(null);
      driveOptions.reset();
      setDriveView("collapsed");
      const account = await fetch(`/api/account?clientId=${encodeURIComponent(clientId)}`, { cache: "no-store" });
      if (!account.ok) throw new Error("Drive changed, but its status could not refresh. Return to this tab to retry.");
      const json = await account.json();
      setHasGoogleDriveConnected(json.driveConnection?.connected ?? json.googleDriveEnabled === true);
      if (json.driveConnection) setDriveConnection(json.driveConnection);
      announceConnectionChange();
    } catch (error) {
      setDriveSwitchError(error instanceof Error ? error.message : "Could not update Drive.");
    } finally {
      setDriveSwitching(false);
    }
  }

  /** Populates campaigns/date state from a successful /analyze response — shared by handleAnalyze (natural detection) and handleMismatchContinueAnyway (forced platform). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyAnalyzeResult(json: any, options?: { preserveProgress?: boolean }) {
    const preserve = options?.preserveProgress === true;
    const campaignList: string[] = json.campaigns || [];
    const validCampaigns = new Set(campaignList);

    setReportContentPrepared(json.reportContentPrepared===true);
    setUploadSessionId(typeof json.uploadSessionId === "string" ? json.uploadSessionId : null);
    setCsvHeaders(Array.isArray(json.headers) ? json.headers : []);
    setMetricHeaderProfile(json.metricHeaderProfile ?? null);
    setCampaigns(campaignList);
    setCampaignSpend(json.campaignSpend || {});
    setDetailCampaigns(Array.isArray(json.detailCampaigns) ? json.detailCampaigns : null);
    setCurrencySymbol(json.currencySymbol ?? initialCurrencySymbol);
    if (json.currencySymbol && json.currencySymbol !== initialCurrencySymbol) setClientMonthlyBudget(null);
    setCampaignSpendLabel(json.campaignSpendLabel ?? "Reporting-period spend");
    setZeroSpendCampaigns(json.zeroSpendCampaigns ?? Object.keys(json.campaignSpend ?? {}).filter(name => json.campaignSpend[name] === 0));
    if (!preserve) { campaignChoiceOverrides.current.clear(); restoredCampaignSelection.current = null; }
    setCampaignSpendResolvedKey(typeof json.uploadSessionId === "string" && typeof json.campaignSpendRequestKey === "string" ? `${json.uploadSessionId}\0${json.campaignSpendRequestKey}` : "");

    if (preserve) {
      setSelectedCampaigns((prev) => {
        const kept = [...prev].filter((name) => validCampaigns.has(name));
        return new Set(kept);
      });
    } else {
      setSelectedCampaigns(new Set<string>(json.selectedCampaigns || []));
    }

    const groups: AdSetGroup[] = json.adSetGroups || [];
    setAdSetGroups(groups);
    setMetaCsvExportProfile(json.metaCsvExportProfile ?? null);
    const validAdSets = new Set(allAdSetKeys(groups));
    setNewAdSetKeys(new Set((json.newAdSetKeys ?? []).filter((key: string) => validAdSets.has(key))));
    setSelectedAdSets(prev => new Set(
      (preserve ? [...prev] : (automationSettings?.wizardOptions?.selectedAdSets ?? json.selectedAdSets ?? [])).filter((key: string) => validAdSets.has(key)),
    ));
    setExpandedCampaigns(new Set());
    setDateBounds(json.dateBounds || null);
    setCsvDateGuidance(json.csvDateGuidance || null);
    setCsvWarningDismissed(false);
    setWeeklyOptions(json.weeklyOptions || null);
    setMtdRange(json.mtdRange || null);
    setMonthComparisonOptions(json.monthComparisonOptions || null);
    setMonthComparisonCoverage(json.monthComparisonCoverage || null);
    setDailyRange(json.dailyRange || null);
    setHasAdLevelCsv(!!json.hasAdLevelCsv);
    if (!activeSetup && reportType === "WEEKLY" && dataSourceMode !== "api") {
    const savedSelection: DateSelection = json.dateSelection || { mode: "last7" };
    const normalizedSelection = normalizeSavedDateSelection(savedSelection, json.weeklyOptions || null);
    setDateMode(normalizedSelection.mode);
    setCustomStart(normalizedSelection.customStart || savedSelection.customStart || "");
    setCustomEnd(normalizedSelection.customEnd || savedSelection.customEnd || "");
    }
    if (["DAY_BREAKDOWN", "DAILY", "MONTHLY", "HISTORICAL"].includes(reportType) && !preserve && !activeSetup && dataSourceMode !== "api") {
      const selected = alignCsvSelection(currentDateSelection(), json.dateBounds, reportType, new Date(), clientTimezone);
      if (selected?.mode === "custom") {
        setDateMode("custom"); setCustomStart(selected.customStart ?? ""); setCustomEnd(selected.customEnd ?? "");
      } else if (["MONTHLY", "HISTORICAL"].includes(reportType)) {
        const selection = monthlySelectionFromBounds(json.dateBounds, new Date(), clientTimezone);
        setReportType(selection.count > 1 ? "HISTORICAL" : "MONTHLY"); setHistoricalMonthCount(selection.count);
        setDateMode("custom"); setCustomStart(selection.startIso); setCustomEnd(selection.endIso);
      }
    }
    if (reportType === "COMPARISON" && comparisonPeriodA && comparisonPeriodB && !preserve && !activeSetup && dataSourceMode !== "api") {
      const periods = alignCsvComparison(comparisonPeriodA, comparisonPeriodB, json.dateBounds, new Date(), clientTimezone);
      setComparisonPeriodA(periods.periodA); setComparisonPeriodB(periods.periodB);
    }
    // Keep the periods chosen before uploading; CSV dates must not silently replace them.
    if (!preserve) {
      resetMetricsState();
      resetPreviewState();
      resetGenerateState();
    }
    if (!preserve && activeSetup) restoreFromImport(campaignList,validAdSets,freshLabels.current);
    setUploadSessionRecovery(null);
  }

  /** Populates data/comparisonData from a successful /preview response, and clears any stale generate/Drive state left over from a previous attempt. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyPreviewResult(json: any) {
    if (json.isComparison) {
      setPreviewKind("comparison");
      setComparisonData(json.data);
      setHistoricalData(null);
      setDayBreakdownData(null);
      setData(null);
    } else if (json.isHistorical) {
      setPreviewKind("historical");
      setHistoricalData(json.data);
      setDayBreakdownData(null);
      setComparisonData(null);
      setData(null);
    } else if (json.isDayBreakdown) {
      setPreviewKind("dayBreakdown");
      setDayBreakdownData(json.data);
      setHistoricalData(null);
      setComparisonData(null);
      setData(null);
    } else {
      setPreviewKind("normal");
      setData(json.data);
      setComparisonData(null);
      setHistoricalData(null);
      setDayBreakdownData(null);
    }
    setCsvVerification(json.csvVerification ?? null);
    if (json.suggestCsvAlign && !csvAlignResults && csvAlignAttemptedRef.current !== csvAlignmentScope) {
      csvAlignAttemptedRef.current = csvAlignmentScope;
      setCsvAlignResults(true);
    }
    setPreviewStatus("idle");
    if (generateStatusRef.current !== "loading" && generateStatusRef.current !== "done" && !pendingGenerationRef.current) {
      resetGenerateState();
    }
  }

  /** Legacy hook for import continue (UI no longer shows a second CTA). */
  function handleImportContinue() {
    if (!uploadSessionId || campaigns.length === 0) return;
    setStep(2);
  }

  // ── Step 1 -> 2: Analyze ────────────────────────────────────────────────
  // Sends the CSV for natural auto-detection first (no platform override —
  // matches how detection has always worked). If the detected platform
  // matches the card the user picked before uploading, dispatch forward
  // immediately (B1 removes the old "Meta Ads detected — Confirm" screen
  // entirely). If it doesn't match, hold on step 1 and show an inline
  // mismatch warning instead — see handleMismatchContinueAnyway/
  // handleMismatchGoBack for the two ways out of it.
  async function handleAnalyze() {
    if (activeSetup && activeSetup.source !== "csv") {
      setSetupMessage("Sync the saved Meta account, or choose Start fresh to switch sources.");
      return;
    }
    if (!mtdFile || !selectedPlatformCard) return;
    if (reportType === "COMPARISON" && !comparisonPeriodsReady()) {
      setAnalyzeStatus("invalid");
      setAnalyzeErrors([{ field: "comparisonPeriod", message: "Choose valid Period A and Period B date ranges ending no later than yesterday." }]);
      return;
    }
    setAnalyzeStatus("loading");
    setAnalyzeErrors([]);
    setAnalyzeMessage(null);
    setMismatchWarning(false);

    const res = await fetchWizardUpload(`/api/clients/${clientId}/reports/analyze`, {
      method: "POST",
      body: buildUploadFormData(mtdFile, { reportType, dateSelection: currentDateSelection(), comparisonPeriodA: reportType === "COMPARISON" ? comparisonPeriodA : undefined, comparisonPeriodB: reportType === "COMPARISON" ? comparisonPeriodB : undefined }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);

    if (!res?.ok || !json) {
      setAnalyzeStatus("error");
      setAnalyzeMessage(uploadFailureMessage(res, json, "Something went wrong analyzing the CSV. Please try again."));
      return;
    }

    // Platform is detected even on an invalid CSV (see the analyze route) —
    // shown alongside the error list so a wrong detection is diagnosable
    // even when validation also failed for an unrelated reason.
    const detected: "META" | "GOOGLE" | "TIKTOK" = json.detectedPlatform || "META";
    setDetectedPlatform(detected);

    if (!json.valid) {
      setPlatform(detected);
      setAnalyzeStatus("invalid");
      setAnalyzeErrors(json.errors || []);
      return;
    }

    if (detected !== selectedPlatformCard) {
      setPlatform(detected);
      setAnalyzeStatus("idle");
      setMismatchWarning(true);
      return;
    }

    setPlatform(detected);
    applyAnalyzeResult(json);
    setAnalyzeStatus("idle");
    rememberPlatformChoice(detected);
    saveClientWizardPreferences(clientId, { importDownloadInstructionsCollapsed: true });
    await dispatchAfterAnalyze(json, detected);
  }

  type ApiSyncMeta = import("./types").ApiSyncMeta & {
    previousMonthCampaignSpend?: Record<string, number>;
  };

  function metaReachWizardFormExtra(): Record<string, unknown> {
    if (!metaAdAccountId) return {};
    return { metaAdAccountId };
  }

  /** API-sync artifacts use a synthetic filename — discard when switching to manual CSV upload. */
  function isApiSyncArtifact(file: File | null): boolean {
    return Boolean(file?.name.includes("-api-sync-"));
  }

  function handleUploadSessionExpired(message?: string) {
    setUploadSessionId(null);
    setUploadSessionRecovery(
      message || "Your parsed upload expired. Re-analyze the same file to continue — no need to re-upload.",
    );
  }

  async function handleReanalyzeSession() {
    if (!mtdFile || !platform) {
      setUploadSessionRecovery(null);
      setStep(1);
      return;
    }
    setReanalyzeSessionStatus("loading");
    setUploadSessionRecovery(null);
    setAnalyzeStatus("loading");
    setAnalyzeMessage(null);

    const res = await fetchWizardUpload(`/api/clients/${clientId}/reports/analyze`, {
      method: "POST",
      body: buildUploadFormData(mtdFile, { platform, reportType, dateSelection: currentDateSelection(), comparisonPeriodA: reportType === "COMPARISON" ? comparisonPeriodA : undefined, comparisonPeriodB: reportType === "COMPARISON" ? comparisonPeriodB : undefined }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setReanalyzeSessionStatus("idle");

    if (!res?.ok || !json?.valid) {
      setAnalyzeStatus("error");
      setAnalyzeMessage(
        json?.error || json?.errors?.[0]?.message || "Could not re-analyze your file. Try uploading again from step 1.",
      );
      return;
    }

    applyAnalyzeResult(json, { preserveProgress: true });
    setAnalyzeStatus("idle");

    const currentStep = stepRef.current;
    if (currentStep >= 2 && selectedCampaigns.size > 0) {
      await ensureObjectivesForSelection(selectedCampaignsKey());
    }
    // The preview effect reacts to the new upload session after React commits it.
    // Calling here reads stale state and duplicates that request.
    showToast("Upload session restored — continue where you left off.");
  }

  /** Import step — network/server error retry; keeps the selected file. */
  function handleRetryAnalyze() {
    void handleAnalyze();
  }

  function handleMtdFileSelected(file: File | null) {
    if (file !== mtdFile) {
      setUploadSessionId(null);
      setUploadSessionRecovery(null);
      invalidateDownstreamFromStep(2);
      setAnalyzeStatus("idle");
      setAnalyzeErrors([]);
      setAnalyzeMessage(null);
      setMismatchWarning(false);
    }
    setMtdFile(file);
  }

  function handleMetaManualReferenceCsvSelected(file: File | null) {
    setMetaManualReferenceCsvFile(file);
    if (!file) {
      setMetaManualReferenceCsvText(null);
      return;
    }
    void file.text().then(
      (text) => setMetaManualReferenceCsvText(text),
      () => setMetaManualReferenceCsvText(null),
    );
  }

  /** A new source/calendar must not leave selectable campaigns or reports from the previous import. */
  function clearImportedWizardData() {
    setMtdFile(null);
    setUploadSessionId(null);
    setAnalyzeStatus("idle");
    setAnalyzeErrors([]);
    setAnalyzeMessage(null);
    setApiSyncStatus("idle");
    setApiSyncError(null);
    setCampaigns([]);
    setCampaignSpend({});
    setZeroSpendCampaigns([]);
    campaignChoiceOverrides.current.clear();
    restoredCampaignSelection.current = null;
    setCampaignSpendResolvedKey("");
    setSelectedCampaigns(new Set());
    setAdSetGroups([]);
    setNewAdSetKeys(new Set());
    setSelectedAdSets(new Set());
    setDateBounds(null);
    setWeeklyOptions(null);
    setMtdRange(null);
    setDailyRange(null);
    setMetaAdAccountId(null);
    resetMetricsState();
    resetPreviewState();
    resetGenerateState();
    setVisitedSteps(new Set([1]));
  }

  function updateApiTimezone(timezone: string) {
    setClientTimezone(timezone);
    clearImportedWizardData();
    if (comparisonPreset !== "custom" && comparisonPreset !== "thisMonth") {
      const periods = comparisonPresetPeriods(comparisonPreset, new Date(), timezone);
      setComparisonPeriodA(periods.periodA); setComparisonPeriodB(periods.periodB);
    }
  }

  function handleDataSourceModeChange(mode: WizardDataSource) {
    setHasSavedImportSource(true);
    if (mode === dataSourceMode) return;
    clearImportedWizardData();
    if (mode === "csv" && isApiSyncArtifact(mtdFile)) {
      setMtdFile(null);
      setUploadSessionId(null);
      setAnalyzeStatus("idle");
      setAnalyzeErrors([]);
      setAnalyzeMessage(null);
      setApiSyncStatus("idle");
      setApiSyncError(null);
      setApiSyncHybridImport(false);
      setMetaSyncDiagnostics(null);
    }
    if (mode === "csv") {
      setMetaManualReferenceCsvFile(null);
      setMetaManualReferenceCsvText(null);
    }
    setDataSourceMode(mode);
  }

  const selectedMetaProfileRef = useRef<string | null>(null);
  const apiProfileRevisionRef = useRef(0);
  function handleApiProfileSelection(
    profileId: string | null,
    changed: boolean,
  ) {
    if (
      changed ||
      (selectedMetaProfileRef.current !== null &&
        selectedMetaProfileRef.current !== profileId)
    ) {
      apiProfileRevisionRef.current++;
      clearImportedWizardData();
      setMetaAdAccountId("");
      setSelectedApiAdAccountId(null);
      setLinkedMetaAdAccountId(null);
      setLinkedMetaAdAccountName(null);
    }
    selectedMetaProfileRef.current = profileId;
  }

  function handleApiAccountChange(accountId: string) {
    if (metaAdAccountId && metaAdAccountId !== accountId) clearImportedWizardData();
    setMetaAdAccountId(accountId);
  }

  function handleApiSyncStart() {
    // Invalidate the old source immediately; a failed refresh must not leave
    // a previous upload/session available behind the new import screen.
    setUploadSessionId(null);
    setMtdFile(null);
    setVisitedSteps(new Set([1]));
    resetPreviewState();
    resetGenerateState();
    setApiSyncStatus("loading");
    setApiSyncError(null);
    setAnalyzeStatus("idle");
    setAnalyzeErrors([]);
    setAnalyzeMessage(null);
  }

  /** After API sync returns a CSV File — analyze with the selected platform forced (no mismatch pause). */
  async function handleApiSynced(file: File, meta?: ApiSyncMeta) {
    if (activeSetup) {
      const issue = setupMismatch(activeSetup, {source:"api",account:meta?.metaAdAccountId, timezone:meta?.accountTimezone ?? clientTimezone, currency:meta?.accountCurrency ?? clientCurrency});
      if (issue) {
        clearImportedWizardData();
        setSetupMessage(issue + " Choose the original source or start fresh.");
        return;
      }
    }
    freshLabels.current = meta?.campaignLabels ?? {};
    const profileRevision = apiProfileRevisionRef.current;
    if (!selectedPlatformCard) return;
    const syncedDateSelection = currentDateSelection();
    setUploadSessionId(null);
    // Revalidate restored selections by campaign ID on every new sync.
    const preserveProgress = !activeSetup && campaigns.length > 0 && platform === selectedPlatformCard && (!meta?.metaAdAccountId || meta.metaAdAccountId === metaAdAccountId);
    resetPreviewState();
    resetGenerateState();
    if (preserveProgress) {
      resyncChoicesRef.current = {
        selectedAdSets: Array.from(selectedAdSets), selectedMetrics: currentSelectedMetricsPayload(),
        campaignObjectives: Object.fromEntries(Array.from(campaignObjectives, ([name, info]) => [name, { resultLabel: info.resultLabel, costLabel: info.costLabel }])),
        campaignMetricOverrides: currentCampaignMetricOverridesPayload(), csvAlignResults,
      };
      metricsFetchedKeyRef.current = null;
      metricsFetchInFlightRef.current = null;
      setMetricsFetchedForSelection(null);
    }
    setApiSyncStatus("idle");
    setApiSyncError(null);
    setApiSyncHybridImport(!!meta?.mergedWithManualReference);
    setMetaSyncDiagnostics(meta?.metaSyncDiagnostics ?? null);
    if (meta?.metaAdAccountId) setMetaAdAccountId(meta.metaAdAccountId);
    if (meta?.linkedMetaAdAccountId) {
      setLinkedMetaAdAccountId(meta.linkedMetaAdAccountId);
      setLinkedMetaAdAccountName(meta.linkedMetaAdAccountName ?? null);
    }
    setMtdFile(file);
    setAnalyzeStatus("loading");
    setAnalyzeErrors([]);
    setAnalyzeMessage(null);
    setMismatchWarning(false);

    const res = await fetchWizardUpload(`/api/clients/${clientId}/reports/analyze`, {
      method: "POST",
      body: buildUploadFormData(file, {
        platform: selectedPlatformCard,
        reportType, historicalMonthCount: reportType === "HISTORICAL" ? historicalMonthCount : undefined, dateSelection: syncedDateSelection, comparisonPeriodA: reportType === "COMPARISON" ? comparisonPeriodA : undefined, comparisonPeriodB: reportType === "COMPARISON" ? comparisonPeriodB : undefined,
        metaCampaignPeriodReach: meta?.campaignPeriodReachMaps,
        metaAdAccountId: meta?.metaAdAccountId,
      }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if(profileRevision !== apiProfileRevisionRef.current)return;

    if (!res?.ok || !json) {
      setAnalyzeStatus("error");
      setAnalyzeMessage(uploadFailureMessage(res, json, "Something went wrong analyzing the synced data. Please try again."));
      return;
    }

    if (!json.valid) {
      setPlatform(selectedPlatformCard);
      setAnalyzeStatus("invalid");
      setAnalyzeErrors(json.errors || []);
      return;
    }

    setPlatform(selectedPlatformCard);
    applyAnalyzeResult(json, { preserveProgress });
    // Freeze the week actually imported. A midnight crossing between sync,
    // preview and generate must not silently request a different week.
    if (reportType === "WEEKLY" && !reportSelection && (syncedDateSelection?.mode !== "custom")) {
      const range = json.weeklyOptions?.[syncedDateSelection?.mode ?? "last7"];
      if (range?.startIso && range?.endIso) {
        setDateMode("custom"); setCustomStart(range.startIso); setCustomEnd(range.endIso);
        setLongRangeConfirmed(true);
      }
    }
    if (!preserveProgress && automationSettings?.campaignNames.length && Array.isArray(json.campaigns)) {
      const names = json.campaigns as string[];
      const saved = new Set(automationSettings.campaignNames);
      campaignChoiceOverrides.current = new Map(names.map(name=>[name,saved.has(name)]));
      setSelectedCampaigns(new Set(names.filter(name=>saved.has(name))));
    }
    setAnalyzeStatus("idle");
    rememberPlatformChoice(selectedPlatformCard);
    saveClientWizardPreferences(clientId, { importDownloadInstructionsCollapsed: true });
    await dispatchAfterAnalyze(json, selectedPlatformCard);
  }

  /** Mismatch warning's "Continue anyway" — re-analyzes with the user's selected platform forced as an override, so a genuinely wrong-platform CSV fails validation honestly instead of silently being parsed as the wrong thing. */
  async function handleMismatchContinueAnyway() {
    if (!mtdFile || !selectedPlatformCard) return;
    setContinueStatus("loading");
    setAnalyzeErrors([]);
    setAnalyzeMessage(null);

    const res = await fetchWizardUpload(`/api/clients/${clientId}/reports/analyze`, {
      method: "POST",
      body: buildUploadFormData(mtdFile, { platform: selectedPlatformCard, reportType, dateSelection: currentDateSelection(), comparisonPeriodA: reportType === "COMPARISON" ? comparisonPeriodA : undefined, comparisonPeriodB: reportType === "COMPARISON" ? comparisonPeriodB : undefined }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setContinueStatus("idle");
    setMismatchWarning(false);

    if (!res?.ok || !json) {
      setAnalyzeStatus("error");
      setAnalyzeMessage(uploadFailureMessage(res, json, "Something went wrong analyzing the CSV. Please try again."));
      return;
    }

    const detected: "META" | "GOOGLE" | "TIKTOK" = json.detectedPlatform || selectedPlatformCard;
    setDetectedPlatform(detected);
    setPlatform(json.platform || selectedPlatformCard);

    if (!json.valid) {
      setAnalyzeStatus("invalid");
      setAnalyzeErrors(json.errors || []);
      return;
    }

    applyAnalyzeResult(json);
    rememberPlatformChoice(selectedPlatformCard);
    saveClientWizardPreferences(clientId, { importDownloadInstructionsCollapsed: true });
    await dispatchAfterAnalyze(json, selectedPlatformCard);
  }

  /** Mismatch warning's "Go back" — just clears the warning locally, no re-fetch, so the user can reconsider the platform card or re-upload a different file. */
  function handleMismatchGoBack() {
    setMismatchWarning(false);
  }

  // ── Step 2: Campaigns ───────────────────────────────────────────────────
  function toggleCampaign(name: string) {
    campaignChoiceOverrides.current.set(name, !selectedCampaigns.has(name));
    setSelectedCampaigns((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  function selectAllCampaigns(include: boolean) {
    campaignChoiceOverrides.current = new Map(campaigns.map(name => [name, include]));
    setSelectedCampaigns(include ? new Set(campaigns) : new Set());
  }

  const campaignSpendRequest = campaignSpendRequestKey({reportType,dateSelection:currentDateSelection(),comparisonPeriodA:comparisonPeriodA ?? undefined,comparisonPeriodB:comparisonPeriodB ?? undefined,historicalMonthCount});
  const campaignSpendLoading = step === 2 && !!uploadSessionId && campaignSpendResolvedKey !== `${uploadSessionId}\0${campaignSpendRequest}`;
  useEffect(() => {
    if (step !== 2 || !uploadSessionId) return;
    const key = `${uploadSessionId}\0${campaignSpendRequest}`;
    if (campaignSpendResolvedKey === key) return;
    const controller = new AbortController();
    void fetch(`/api/clients/${clientId}/reports/upload-session-context`, {
      method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,
      body:JSON.stringify({uploadSessionId,...JSON.parse(campaignSpendRequest)}),
    }).then(async response => {
      const context = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !context.campaignSpend || !Array.isArray(context.selectedCampaigns) || !Array.isArray(context.campaigns)) throw new Error("Campaign spend unavailable");
      setCampaigns(context.campaigns);
      setCampaignSpend(context.campaignSpend);
      setDetailCampaigns(Array.isArray(context.detailCampaigns) ? context.detailCampaigns : null);
      setZeroSpendCampaigns(context.zeroSpendCampaigns ?? Object.keys(context.campaignSpend).filter(name => context.campaignSpend[name] === 0));
      setCampaignSpendLabel(context.campaignSpendLabel ?? "Reporting-period spend");
      const defaults = restoredCampaignSelection.current ?? new Set<string>(context.selectedCampaigns);
      setSelectedCampaigns(new Set<string>((context.campaigns as string[]).filter(name => campaignChoiceOverrides.current.get(name) ?? defaults.has(name))));
    }).catch(() => {
      if (controller.signal.aborted) return;
      setCampaignSpend({}); setZeroSpendCampaigns([]);
      setCampaignSpendLabel("Spend unavailable for the selected period. Return to Import and analyze again.");
      // Preserve user choices; never label stale or unavailable values as zero.
    })
      .finally(() => { if (!controller.signal.aborted) setCampaignSpendResolvedKey(key); });
    return () => controller.abort();
  },[step,uploadSessionId,campaignSpendRequest,clientId,campaignSpendResolvedKey]);

  /**
   * The Objective Confirmation dropdown's fixed option list is the common
   * full OBJECTIVE_DROPDOWN_OPTIONS list (see result-type-map.ts) —
   * but the engine's own detection can legitimately return something rarer
   * that isn't one of them (e.g. "AD RECALL LIFT"). Rather than silently
   * mis-mapping that to the nearest dropdown entry (misrepresenting what
   * the engine actually found), this synthesizes a matching option carrying
   * the real detected label/cost text so the dropdown always shows ground
   * truth as its pre-selected value, even outside the common list.
   */
  function objectiveInfoForResultLabel(resultLabel: string, costLabel: string): ObjectiveInfo {
    return objectiveInfoForDetectedLabel(resultLabel, costLabel);
  }

  /** Converts the /metrics route's `campaignObjectives` JSON (plain object, `{resultLabel, costLabel, source}` per normalized campaign name — source is "cached" | "resultType" | "columnData", see objective.ts's ObjectiveConfidence) into the wizard's own Map<string, ObjectiveInfo> + confidence state shapes. */
  function campaignObjectivesFromJson(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    json: Record<string, any> | undefined | null,
  ): {
    objectives: Map<string, ObjectiveInfo>;
    confidence: Map<string, "cached" | "high" | "medium" | "low" | "verify">;
    requiresConfirmation: Map<string, boolean>;
  } {
    const objectives = new Map<string, ObjectiveInfo>();
    const confidence = new Map<string, "cached" | "high" | "medium" | "low" | "verify">();
    const requiresConfirmation = new Map<string, boolean>();
    if (!json) return { objectives, confidence, requiresConfirmation };
    for (const [name, info] of Object.entries(json)) {
      if (!info?.resultLabel || !info?.costLabel) continue;
      objectives.set(name, objectiveInfoForResultLabel(info.resultLabel, info.costLabel));
      if (info.confidence === "cached" || info.confidence === "high" || info.confidence === "medium" || info.confidence === "low" || info.confidence === "verify") {
        confidence.set(name, info.confidence);
      }
      if (info.requiresConfirmation === true) requiresConfirmation.set(name, true);
    }
    return { objectives, confidence, requiresConfirmation };
  }

  /**
   * Populates the Confirm Objectives step's dropdowns + the Metric Cards
   * step's review grid — one /metrics call covers both, keyed off
   * whatever `selectedCampaigns` is AT THE TIME THIS RUNS. Only ever called
   * from handleCampaignsContinue's click handler below, deliberately never
   * chained synchronously right after a setSelectedCampaigns(...) call
   * elsewhere: reading selectedCampaigns synchronously in the same
   * function that just set it reads the PRE-render value (React batches
   * the update), which is how this used to silently send
   * selectedCampaigns: [] — filterRowsByCampaigns's "empty array means
   * nothing selected" convention then zeroed out every row, so
   * buildCampaignObjectiveMapWithConfidence had nothing to detect from and
   * every dropdown fell back to the generic RESULTS option. Reading it
   * here, in a function invoked from a later user click, is always the
   * fully-committed value.
   */
  async function fetchObjectivesAndMetrics(isCurrent: () => boolean) {
    setMetricsStatus("loading");
    setTouchedObjectiveCampaigns(new Set());
    setPerCampaignMinWarning(null);

    const res = await fetchWizardUpload(`/api/clients/${clientId}/reports/metrics`, {
      method: "POST",
      body: buildUploadFormData(
        mtdFile,
        { platform, selectedCampaigns: Array.from(selectedCampaigns), reportType },
        uploadSessionId,
      ),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);

    // Selection keys can repeat after a re-upload or a quick A → B → A.
    if (!isCurrent()) return { ok: false };

    if (json?.uploadSessionExpired) {
      handleUploadSessionExpired(json.error);
      setMetricsStatus("error");
      return { ok: false };
    }

    if (!res?.ok || !json || json.error) {
      // Keep the campaign choice, but never treat missing metrics as a valid selection.
      setMetricsStatus("error");
      setPerCampaignMetrics(new Map());
      setPerCampaignAvailablePool(new Map());
      setCampaignObjectives(new Map());
      setCampaignObjectiveConfidence(new Map());
      setCampaignRequiresConfirmation(new Map());
      setCampaignCsvResultTypes(new Map());
      return { ok: false };
    }

    if (json.metricHeaderProfile) setMetricHeaderProfile(json.metricHeaderProfile);
    setPerCampaignMetrics(new Map(Object.entries(json.perCampaignSelection || {})));
    setPerCampaignAvailablePool(new Map(Object.entries(json.perCampaignAvailable || {})));
    const { objectives, confidence, requiresConfirmation } = campaignObjectivesFromJson(json.campaignObjectives);
    const restoredChoices = resyncChoicesRef.current ?? (!automationMetricsRestored.current ? automationSettings?.wizardOptions : null);
    if (restoredChoices) {
      const saved = restoredChoices;
      for (const [name,value] of Object.entries(saved.campaignObjectives ?? {})) {
        const detected = objectives.get(name);
        if (!detected) continue;
        objectives.set(name,objectiveInfoForResultLabel(value.resultLabel,value.costLabel));
        if (detected.resultLabel !== value.resultLabel) { requiresConfirmation.set(name,true); confidence.set(name,"verify"); }
      }
      const selections = new Map<string,SelectedMetric[]>(Object.entries(json.perCampaignSelection || {}));
      for (const [name,keys] of Object.entries(saved.campaignMetricOverrides ?? {})) {
        const pool = [...(json.perCampaignSelection?.[name] ?? []),...(json.perCampaignAvailable?.[name] ?? [])] as SelectedMetric[];
        const restored = keys.flatMap(key=>{ const fresh=pool.find(metric=>metric.key===key); const prior=saved.selectedMetrics?.find(metric=>metric.key===key); return fresh ? [{...fresh,...prior}] : []; });
        if (restored.length) selections.set(name,restored);
        if (activeSetup && restored.length !== keys.length) setMetricNotice("Some saved metrics are missing. Review the available metrics for each campaign.");
      }
      const view = pendingView.current;
      if (view) {
        const skipped = new Set<string>();
        let added = false;
        for (const [name, defaults] of selections) {
          const savedGoal = view.goals.get(name);
          const detected = objectives.get(name);
          if (detected && savedGoal && savedGoal.toLowerCase() !== detected.resultLabel.toLowerCase()) {
            requiresConfirmation.set(name,true);
            confidence.set(name,"verify");
          }
          if (!view.keys?.length) continue;
          const choice = viewMetrics(view.keys,defaults,json.perCampaignAvailable?.[name] ?? [], detected?.resultLabel ?? "");
          choice.skipped.forEach(key=>skipped.add(key));
          added ||= choice.added > 0;
          selections.set(name,choice.selected);
        }
        setMetricNotice([skipped.size ? "Unavailable for some campaigns: " + [...skipped].join(", ") + "." : "",
          added ? "Recommended metrics were added to meet the report minimum. Review the metric cards." : ""].filter(Boolean).join(" "));
        pendingView.current = null;
      }
      setPerCampaignMetrics(selections);
      if (!resyncChoicesRef.current) automationMetricsRestored.current = true;
      resyncChoicesRef.current = null;
    }
    setCampaignObjectives(objectives);
    setCampaignObjectiveConfidence(confidence);
    setCampaignRequiresConfirmation(requiresConfirmation);
    setCampaignCsvResultTypes(new Map(Object.entries(json.campaignCsvResultTypes || {})));
    setMetricsStatus("idle");
    return { ok: true };
  }

  /** After a successful analyze, always continue to campaign selection. */
  async function dispatchAfterAnalyze(
    _analyzeJson: {
      campaigns?: string[];
      headers?: string[];
      adSetGroups?: AdSetGroup[];
      dateBounds?: { minIso: string; maxIso: string } | null;
    },
    _adsPlatform: "META" | "GOOGLE" | "TIKTOK",
  ) {
    if (reportType === "DAY_BREAKDOWN") {
      const bounds = _analyzeJson.dateBounds;
      const range = alignCsvRange({ startIso: customStart, endIso: customEnd }, bounds, reportType, new Date(), clientTimezone);
      if (!customStart || !customEnd || range.startIso > range.endIso || !bounds || range.startIso < bounds.minIso || range.endIso > bounds.maxIso) {
        setAnalyzeStatus("invalid");
        setAnalyzeErrors([{ field: "dateSelection", message: "Your CSV does not cover the selected daily report dates. Export a Day-wise breakdown CSV covering the entire selected range, or change your dates above." }]);
        return;
      }
    }
    setStep(2);
  }

  function selectedCampaignsKey(): string {
    return [...selectedCampaigns].sort().join("\0");
  }

  /** One in-flight /metrics call per selection key — shared by prefetch and Continue. */
  function ensureObjectivesForSelection(key: string): Promise<void> {
    if (!mtdFile && !uploadSessionId) return Promise.resolve();
    if (!key) return Promise.resolve();

    if (metricsFetchedKeyRef.current === key) return Promise.resolve();
    if (metricsFetchInFlightRef.current?.key === key) {
      return metricsFetchInFlightRef.current.promise;
    }

    setMetricsFetchedForSelection(null);
    const promise: Promise<void> = fetchObjectivesAndMetrics(
      () => metricsFetchInFlightRef.current?.promise === promise,
    )
      .then(({ ok }) => {
        if (metricsFetchInFlightRef.current?.promise !== promise) return;
        // Record that the attempt finished to stop the prefetch effect. Only
        // successful selections are cached, so an explicit retry always runs.
        metricsFetchedKeyRef.current = ok ? key : null;
        setMetricsFetchedForSelection(key);
      })
      .finally(() => {
        if (metricsFetchInFlightRef.current?.promise === promise) {
          metricsFetchInFlightRef.current = null;
        }
      });

    metricsFetchInFlightRef.current = { key, promise };
    return promise;
  }

  function hasBlockingObjectives(): boolean {
    return campaigns.some((name) => {
      const normalized = normalizeCampaignName(name);
      return (
        selectedCampaigns.has(name) &&
        campaignRequiresConfirmation.get(normalized) === true &&
        !touchedObjectiveCampaigns.has(normalized)
      );
    });
  }

  // ── Step 2: Campaigns + Objectives -> Metric Cards ──────────────────────
  async function handleCampaignsContinue() {
    if (missingChoices) return;
    if (campaignSpendLoading || (!reportSelection && metricsStatus !== "idle")) return;
    void saveSelection({ campaigns, selectedCampaigns: Array.from(selectedCampaigns),
      ...(supportsAdSetSlides(reportType) && uploadSessionId ? { uploadSessionId, selectedAdSets: Array.from(selectedAdSets) } : {}),
    });
    const selectionKey = selectedCampaignsKey();
    if(reportSelection){setStep(4);return;}
    await ensureObjectivesForSelection(selectionKey);

    if (metricsFetchedKeyRef.current !== selectionKey || hasBlockingObjectives()) return;
    setStep(3);
  }

  const selectedCampaignsKeyValue = useMemo(() => [...selectedCampaigns].sort().join("\0"), [selectedCampaigns]);

  // When selection changes, drop cached objectives so the prefetch refetches.
  useEffect(() => {
    if (metricsFetchedKeyRef.current && metricsFetchedKeyRef.current !== selectedCampaignsKeyValue) {
      metricsFetchedKeyRef.current = null;
      setMetricsFetchedForSelection(null);
    }
  }, [selectedCampaignsKeyValue]);

  // ── Step 3 -> 4: Metric Cards -> Report Period & Generate ───────────────
  function handleMetricsContinue() {
    setPerCampaignMinWarning(null);
    setObjectivesLockedForReport(true);
    saveClientWizardPreferences(clientId, { metricsStepConfirmed: true });
    setStep(4);
  }

  function canNavigateProgress(target: Step): boolean {
    if (missingChoices && target > 2) return false;
    if (analyzeStatus === "loading" || apiSyncStatus === "loading" || generateStatus === "loading") return false;
    if (target !== step && !visitedSteps.has(target)) return false;
    if (target <= step) return true;
    if (!uploadSessionId || campaigns.length === 0) return false;
    if (target === 2) return true;
    if (!selectedCampaigns.size || campaignSpendLoading || metricsStatus === "loading" || hasBlockingObjectives()) return false;
    if (reportSelection) return true;
    if (metricsStatus === "error" || metricsFetchedForSelection !== selectedCampaignsKey()) return false;
    if (target === 3 || reportSelection || reportType === "COMPARISON" || reportType === "DAY_BREAKDOWN") return true;
    return campaigns.filter(name => selectedCampaigns.has(name)).every(name => {
      const count = perCampaignMetrics.get(normalizeCampaignName(name))?.length ?? 0;
      return count >= MIN_SELECTED_METRICS && count <= MAX_TOTAL_METRICS;
    });
  }

  /** Labels only review reached screens. Continue CTAs unlock new destinations. */
  function navigateProgress(target: Step) {
    if (target === step || !canNavigateProgress(target)) return;
    showStep(target);
  }

  // ── Improvement 2: ad-set selection (nested under each campaign row) ────
  function toggleCampaignExpanded(campaignName: string) {
    setExpandedCampaigns((prev) => {
      const next = new Set(prev);
      if (next.has(campaignName)) next.delete(campaignName);
      else next.add(campaignName);
      return next;
    });
  }

  function toggleAdSet(campaignName: string, adSetName: string) {
    const key = adSetKey(campaignName, adSetName);
    setSelectedAdSets((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function selectAllAdSetsForCampaign(campaignName: string, adSetNames: string[]) {
    setSelectedAdSets((prev) => {
      const next = new Set(prev);
      for (const name of adSetNames) next.add(adSetKey(campaignName, name));
      return next;
    });
  }

  function deselectAllAdSetsForCampaign(campaignName: string, adSetNames: string[]) {
    setSelectedAdSets((prev) => {
      const next = new Set(prev);
      for (const name of adSetNames) next.delete(adSetKey(campaignName, name));
      return next;
    });
  }

  /** Recompute this campaign's metric card defaults when its objective changes. */
  function refreshCampaignMetrics(normalized: string, info: ObjectiveInfo) {
    if (csvHeaders.length === 0) return;
    const bundle = buildCampaignMetricBundle(platform, csvHeaders, info.resultLabel, info.costLabel, undefined, metricHeaderProfile?.campaigns[normalized] ?? []);
    setPerCampaignMetrics((prev) => new Map(prev).set(normalized, bundle.selection));
    setPerCampaignAvailablePool((prev) => new Map(prev).set(normalized, bundle.available));
  }

  // ── Step 3: Objective Confirmation (the permanent objective-detection fix) ──
  /** Dropdown onChange — records the user's choice AND marks the campaign as touched, so only campaigns the user actually reviewed/changed are sent back as an override (see currentCampaignObjectivesPayload) — an untouched campaign keeps the engine's own true detection rather than a copy of whatever was pre-filled. Keyed by normalizeCampaignName, matching the server's own campaignObjectiveMap keys exactly. Also clears any confidence badge for this campaign — once the user has picked a value themselves, a badge describing where the PRE-fill came from is no longer meaningful. */
  function setCampaignObjective(campaignName: string, objectiveKey: string) {
    const option = OBJECTIVE_DROPDOWN_OPTIONS.find((o) => o.key === objectiveKey);
    if (!option) return;
    const normalized = normalizeCampaignName(campaignName);
    setCampaignObjectives((prev) => new Map(prev).set(normalized, option));
    setTouchedObjectiveCampaigns((prev) => new Set(prev).add(normalized));
    refreshCampaignMetrics(normalized, option);
    setCampaignObjectiveConfidence((prev) => {
      if (!prev.has(normalized)) return prev;
      const next = new Map(prev);
      next.delete(normalized);
      return next;
    });
    // Thing 2 — the user has now actively picked a value; "verify" no
    // longer blocks Continue for this campaign regardless of what the
    // engine originally detected.
    setCampaignRequiresConfirmation((prev) => {
      if (!prev.has(normalized)) return prev;
      const next = new Map(prev);
      next.delete(normalized);
      return next;
    });
  }

  /**
   * Sent to preview/generate as explicit objective overrides — ONLY campaigns
   * the user manually changed in the dropdown. Engine-detected values (including
   * cache-backed pre-fills that agree with fresh detection) are never sent here;
   * buildReportData re-detects from the CSV rows so swapped uploads cannot inherit
   * another account's stale cache.
   */
  function currentCampaignObjectivesPayload(): Record<string, { resultLabel: string; costLabel: string }> | undefined {
    if (campaignObjectives.size === 0) return undefined;
    // After metrics continue, every objective shown in
    // the wizard is what preview verification and generate must use — matches
    // the /metrics step and avoids engine re-detection drift on first-time clients.
    if (objectivesLockedForReport) {
      const out: Record<string, { resultLabel: string; costLabel: string }> = {};
      for (const [name, info] of campaignObjectives) {
        out[name] = { resultLabel: info.resultLabel, costLabel: info.costLabel };
      }
      return out;
    }
    const relevant = new Set(touchedObjectiveCampaigns);
    if (relevant.size === 0) return undefined;
    const out: Record<string, { resultLabel: string; costLabel: string }> = {};
    for (const name of relevant) {
      const info = campaignObjectives.get(name);
      if (info) out[name] = { resultLabel: info.resultLabel, costLabel: info.costLabel };
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }

  /**
   * Part 3 — the full set of every campaign shown on the Objective
   * Confirmation step (cached pre-fills, engine detections the user never
   * touched, AND anything the user manually edited) — clicking Continue
   * past that step is an implicit confirmation of whatever it currently
   * shows, so ALL of it (not just the touched subset above) is what gets
   * written back to the client's objective memory cache once the report
   * actually generates (see handleGenerate). Only sent on the final
   * generate request, never preview — the cache should only grow from a
   * report the user actually committed to.
   */
  function confirmedCampaignObjectivesPayload(): Record<string, { key: string; resultLabel: string; costLabel: string }> | undefined {
    if (campaignObjectives.size === 0) return undefined;
    const out: Record<string, { key: string; resultLabel: string; costLabel: string }> = {};
    for (const [name, info] of campaignObjectives) {
      out[name] = { key: info.key, resultLabel: info.resultLabel, costLabel: info.costLabel };
    }
    return out;
  }

  /**
   * Thing 2 (three-layer objective architecture rebuild) — the 5 badges the
   * Objective Confirmation step shows below each campaign's dropdown.
   * "cached" (green check) is the highest confidence: this exact client has
   * confirmed this exact campaign before. "high"/"medium" (green check) —
   * detected from result_type or column data; copy nudges a dropdown change
   * only if wrong. "low" (amber check) — detected from a lead-family column;
   * website vs meta form is the pair agencies most often confuse.
   * "verify" (loud red pill) is genuinely ambiguous or has no real signal at
   * all — pairs with campaignRequiresConfirmation, which blocks Continue for
   * that campaign until the user picks a value. Returns null for a campaign
   * with no confidence tag at all (the user has already touched its
   * dropdown — see setCampaignObjective — so nothing needs to be shown).
   */
  function objectiveConfidenceBadge(tier: "cached" | "high" | "medium" | "low" | "verify" | undefined) {
    // Cached objectives still pre-fill the dropdown; CSV matchup line replaces the old badge.
    if (tier === "cached") return null;
    if (tier === "high" || tier === "medium") {
      return {
        icon: "✓",
        text: wizardObjectiveBadgeText(locale, "high").text,
        className: "nre-wizard-confidence--ok",
        pill: false,
      };
    }
    if (tier === "low") {
      return {
        icon: "✓",
        text: wizardObjectiveBadgeText(locale, "low").text,
        className: "nre-wizard-confidence--warn",
        pill: false,
      };
    }
    if (tier === "verify") {
      return {
        icon: "⚠",
        text: wizardObjectiveBadgeText(locale, "verify").text,
        className: "nre-wizard-confidence--required",
        pill: true,
      };
    }
    return null;
  }

  // ── Step 4: Metrics, Thing 3 (three-layer objective architecture rebuild) ──
  // Every function below operates on ONE campaign's own independent
  // selection — there is no shared account-wide list to narrow per campaign
  // anymore (see perCampaignMetrics/perCampaignAvailablePool state above).

  /** This campaign's still-addable pool — its fixed perCampaignAvailablePool candidates minus whatever's currently in its own pill list, so removing a pill makes it reappear here and adding one removes it, entirely computed (no separately-tracked "available" state to drift out of sync). */
  function campaignAvailableMetrics(normalizedName: string): SelectedMetric[] {
    const pool = perCampaignAvailablePool.get(normalizedName) ?? [];
    const selected = perCampaignMetrics.get(normalizedName) ?? [];
    return filterAddableMetrics(pool, selected);
  }

  /** Removes one metric pill from a single campaign's own list — never affects any other campaign. Enforces the 4-metric minimum, scoped per-campaign. */
  function removeCampaignMetric(normalizedName: string, key: string) {
    const current = perCampaignMetrics.get(normalizedName) ?? [];
    if (current.length <= MIN_SELECTED_METRICS) {
      setPerCampaignMinWarning(`Each campaign needs at least ${MIN_SELECTED_METRICS} metric cards.`);
      return;
    }
    setPerCampaignMinWarning(null);
    setPerCampaignMetrics((prev) => new Map(prev).set(normalizedName, current.filter((m) => m.key !== key)));
  }

  /** Extra pages are automatic; never interrupt adding a CSV-backed metric. */
  function addCampaignMetric(normalizedName: string, metric: SelectedMetric) {
    const current = perCampaignMetrics.get(normalizedName) ?? [];
    if (current.some(item => item.key === metric.key)) return;
    if (evaluateAddMetric(current.length) === "blocked_max") {
      setPerCampaignMinWarning(`Choose up to ${MAX_TOTAL_METRICS} metrics per campaign. Remove one to add another.`);
      return;
    }
    setPerCampaignMinWarning(null);
    setPerCampaignMetrics(prev => {
      const latest = prev.get(normalizedName) ?? [];
      if (latest.some(item => item.key === metric.key) || latest.length >= MAX_TOTAL_METRICS) return prev;
      return new Map(prev).set(normalizedName, [...latest, metric]);
    });
  }

  /** Sent to the preview/generate APIs as the account-wide "wizard is driving metric selection at all" signal and the padding candidate pool's own baseline (report-data.ts's redistributeCardSlots) — the union of campaign metric definitions, deduped by key. Each campaign's exact ordered list reaches its slides through currentCampaignMetricOverridesPayload. */
  function currentSelectedMetricsPayload(): SelectedMetric[] | undefined {
    if (perCampaignMetrics.size === 0) return undefined;
    const union = new Map<string, SelectedMetric>();
    for (const metrics of perCampaignMetrics.values()) {
      for (const m of metrics) union.set(m.key, m);
    }
    return union.size > 0 ? [...union.values()] : undefined;
  }

  /** Every selected campaign's own exact metric list, as a hard per-campaign override (report-data.ts's campaignMetricOverrides) — Thing 3: each campaign shows only its own objective-relevant metrics, never a shared/narrowed account-wide list. */
  function currentCampaignMetricOverridesPayload(): Record<string, string[]> | undefined {
    if (perCampaignMetrics.size === 0) return undefined;
    return Object.fromEntries([...perCampaignMetrics].map(([name, metrics]) => [name, metrics.map((m) => m.key)]));
  }

  /**
   * Objective-colored accent for each Metric Review campaign card — amber
   * for leads, coral for purchase/sales, green for reach/awareness, blue
   * for everything else (traffic/engagement). Drives both the card's own
   * top border and its header pill badge, so the two always match. Video
   * objectives keep their own purple accent (not one of the 4 categories
   * the redesign spec names, but a pre-existing distinction worth keeping
   * rather than folding into the generic blue "everything else" bucket).
   */
  function objectiveAccent(resultLabel: string | undefined): { badgeClassName: string; borderHex: string } {
    const label = (resultLabel ?? "").toUpperCase();
    if (label.includes("LEAD")) return { badgeClassName: "nre-wizard-objective-pill nre-wizard-objective-pill--leads", borderHex: "#f6ad55" };
    if (label.includes("PURCHASE") || label.includes("SALE")) {
      return { badgeClassName: "nre-wizard-objective-pill nre-wizard-objective-pill--sales", borderHex: "#fc8181" };
    }
    if (label.includes("REACH") || label.includes("IMPRESSION") || label.includes("RECALL") || label.includes("AWARENESS")) {
      return { badgeClassName: "nre-wizard-objective-pill nre-wizard-objective-pill--reach", borderHex: "#68d391" };
    }
    if (label.includes("VIDEO") || label.includes("THRUPLAY")) {
      return { badgeClassName: "nre-wizard-objective-pill nre-wizard-objective-pill--video", borderHex: "#b794f4" };
    }
    return { badgeClassName: "nre-wizard-objective-pill nre-wizard-objective-pill--default", borderHex: "#63b3ed" };
  }

  // ── Step 5: Dates ───────────────────────────────────────────────────────
  function validateCustomRange(): boolean {
    if (dateMode !== "custom") return true;
    if (!customStart || !customEnd) {
      setCustomRangeError("Choose a start and end date.");
      return false;
    }
    if (dateBounds && (customStart < dateBounds.minIso || customEnd > dateBounds.maxIso)) {
      setCustomRangeError(
        `The uploaded CSV only has data from ${formatIso(dateBounds.minIso)} to ${formatIso(dateBounds.maxIso)}. Choose dates within that range.`,
      );
      return false;
    }
    if (customStart > customEnd) {
      setCustomRangeError("Start date must be before end date.");
      return false;
    }
    setCustomRangeError(null);
    return true;
  }

  function comparisonPeriodsReady(): boolean {
    const yesterday = reportCalendarYesterday(new Date(), clientTimezone);
    return [comparisonPeriodA, comparisonPeriodB].every(period => !!period?.startIso && !!period.endIso && period.startIso <= period.endIso && period.endIso <= yesterday);
  }

  /**
   * Step 3's Reporting Period section and its Generate section share one
   * screen now, so there's no separate "Continue" click left to hang this
   * fetch off of — see the useEffect right below, which calls this
   * automatically whenever the user changes something here while on Step 3
   * (and once, right on arrival). Self-guarding: bails out silently while
   * a WEEKLY custom range is incomplete/needs the >7-day confirmation, or
   * shows the inline error for an incomplete Comparison period, exactly the
   * same validation the old standalone Dates step's "Continue" button used
   * to gate on.
   */
  function releasePreviewLoadingState(status: PreviewStatus = "idle") {
    setPreviewRefreshing(false);
    setPreviewStatus(status);
  }

  async function fetchPreview(options?: { csvAlignResults?: boolean; recoveryIncidentId?: string }): Promise<CsvVerificationResult | null> {
    previewAbortRef.current?.abort();
    const controller = new AbortController();
    previewAbortRef.current = controller;
    if (previewDebounceRef.current) clearTimeout(previewDebounceRef.current);
    const alignForRequest = options?.csvAlignResults ?? csvAlignResults;
    if (!mtdFile && !uploadSessionId) {
      setPreviewMessage("Go back to Import and sync or upload your data again.");
      releasePreviewLoadingState("error");
      return null;
    }
    // Monthly has no weekly period selector at all — none of the custom-
    // range validation/confirmation below applies, and no dateSelection is
    // sent (buildReportData then uses the full MTD data with no weekly
    // window — see report-data.ts's primaryRows). Comparison has its own
    // Period A/B requirement instead.
    if (reportType === "WEEKLY" || reportType === "DAY_BREAKDOWN") {
      if (dateMode === "custom" && (!customStart || !customEnd)) {
        setCustomRangeError("Choose a start and end date.");
        releasePreviewLoadingState("idle");
        return null;
      }
      if (!validateCustomRange()) {
        releasePreviewLoadingState("idle");
        return null;
      }
      if (reportType === "WEEKLY") {
        const spanDays = customSpanDays();
        if (dateMode === "custom" && spanDays !== null && spanDays > 7 && !longRangeConfirmed && !reportSelection) {
          releasePreviewLoadingState("idle");
          return null;
        }
      }
    }

    if (reportType === "DAY_BREAKDOWN" && platform !== "META") {
      setPreviewStatus("invalid");
      setPreviewErrors([
        { field: "reportType", message: "Daily table reports are available for Meta only in this version." },
      ]);
      return null;
    }

    if (reportType === "COMPARISON" && !comparisonPeriodsReady()) {
      setPreviewStatus("invalid");
      setPreviewErrors([{ field: "comparisonPeriod", message: "Choose both Period A and Period B date ranges." }]);
      return null;
    }

    if (reportType === "HISTORICAL" && (historicalMonthCount < 2 || historicalMonthCount > 12)) {
      setPreviewStatus("invalid");
      setPreviewErrors([{ field: "historicalMonthCount", message: "Choose between 2 and 12 months." }]);
      return null;
    }

    if (reportType === "CREATIVE" && !hasAdLevelCsv) {
      setPreviewStatus("invalid");
      setPreviewErrors([
        {
          field: "mtdDailyCsv",
          message: "Upload an Ad-level CSV (Ads tab in Meta Ads Manager) to generate a Creative report.",
        },
      ]);
      return null;
    }

    const dateSelection =
      ["WEEKLY", "DAY_BREAKDOWN", "MONTHLY", "DAILY", "HISTORICAL"].includes(reportType) ? currentDateSelection() : undefined;
    // Shared server preference is weekly-only; other periods live in type-specific wizard state.
    if (dateSelection && (reportType === "WEEKLY" || reportType === "DAY_BREAKDOWN")) void saveSelection({ dateSelection });

    const hasExistingPreview = !!(data || comparisonData || historicalData || dayBreakdownData);
    if (!hasExistingPreview) {
      setPreviewStatus("loading");
    } else {
      setPreviewRefreshing(true);
    }
    setPreviewErrors([]);
    setPreviewMessage(null);

    const res = await fetchWizardUpload(`/api/clients/${clientId}/reports/preview`, {
      method: "POST",
      signal: controller.signal,
      body: buildUploadFormData(
        mtdFile,
        {
          selectedCampaigns: Array.from(selectedCampaigns),
          selectedAdSets: supportsAdSetSlides(reportType) ? activeAdSetKeys(adSetGroups, selectedAdSets, selectedCampaigns) : [],
          selectedMetrics: currentSelectedMetricsPayload(),
          campaignObjectives: currentCampaignObjectivesPayload(),
          campaignMetricOverrides: currentCampaignMetricOverridesPayload(),
          dateSelection,
          reportType,
          platform,
          dailyExcludedMetricKeys: reportType === "DAY_BREAKDOWN" ? dailyExcludedMetricKeys : undefined,
          dailyMetricKeys: reportType === "DAY_BREAKDOWN" ? dailyMetricKeys : undefined,
          comparisonMetricKeys: reportType === "COMPARISON" ? comparisonMetricKeys : undefined,
          comparisonPeriodA: reportType === "COMPARISON" ? comparisonPeriodA : undefined,
          comparisonPeriodB: reportType === "COMPARISON" ? comparisonPeriodB : undefined,
          historicalMonthCount: reportType === "HISTORICAL" ? historicalMonthCount : undefined,
          showBudgetPacingOnCover: showBudgetOnCover,
          includePreviousMonthComparison,
          previousMonthSelectedCampaigns: previousMonthSelectedCampaigns ?? undefined,
          csvAlignResults: alignForRequest,
          recoveryIncidentId: options?.recoveryIncidentId,
          ...metaReachWizardFormExtra(),
        },
        uploadSessionId,
      ),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (controller.signal.aborted || previewAbortRef.current !== controller) return null;

    if (json?.uploadSessionExpired) {
      handleUploadSessionExpired(json.error);
      setPreviewStatus("error");
      setPreviewRefreshing(false);
      return null;
    }

    if (!res?.ok || !json) {
      setPreviewStatus("error");
      const apiMsg =
        typeof json?.error === "string"
          ? json.error
          : Array.isArray(json?.errors) && json.errors[0]?.message
            ? String(json.errors[0].message)
            : null;
      setPreviewMessage(apiMsg ?? "Something went wrong building the preview. Please try again.");
      setPreviewRefreshing(false);
      return null;
    }
    if (!json.valid) {
      setPreviewStatus("invalid");
      setPreviewErrors(json.errors || []);
      setPreviewRefreshing(false);
      return null;
    }

    applyPreviewResult(json);
    setPreviewRefreshing(false);
    return (json.csvVerification as CsvVerificationResult | undefined) ?? null;
  }

  // Google Ads has no Reporting Period section on Step 5 at all (see this
  // file's header) — dispatchAfterAnalyze already fetched its one-shot
  // preview directly, so this effect only ever runs for Meta. Re-fires
  // fetchPreview on every arrival at Step 5 and on every subsequent change
  // to the Reporting Period inputs while already there; applyPreviewResult
  // calls resetGenerateState() on each success, so editing dates after a
  // report was already generated naturally clears the stale download links
  // and brings the Generate button back — no separate "back to dates"
  // navigation needed.
  const previousMonthSelectionFingerprint = JSON.stringify(previousMonthSelectedCampaigns);
  const selectedCampaignsFingerprint = useMemo(
    () => Array.from(selectedCampaigns).sort().join("\0"),
    [selectedCampaigns],
  );
  const selectedAdSetsFingerprint = useMemo(
    () => Array.from(selectedAdSets).sort().join("\0"),
    [selectedAdSets],
  );
  const objectivesFingerprint = useMemo(
    () =>
      [...campaignObjectives.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}:${v.resultLabel}:${v.costLabel}`)
        .join("|"),
    [campaignObjectives],
  );
  const metricsFingerprint = useMemo(
    () =>
      JSON.stringify(
        [...perCampaignMetrics.entries()].sort(([a], [b]) => a.localeCompare(b)),
      ),
    [perCampaignMetrics],
  );

  const csvAlignmentScope = JSON.stringify([reportType, dateMode, customStart, customEnd, selectedCampaignsFingerprint]);
  const csvAlignResults = csvAlignment.scope === csvAlignmentScope && csvAlignment.enabled;
  function setCsvAlignResults(enabled: boolean) {
    setCsvAlignment({ scope: csvAlignmentScope, enabled });
  }

  useEffect(() => {
    if (step !== 4 || !usesFullAdWizard(platform)) return;
    if(reportSelection&&!reportContentPrepared)return;
    // Keep the post-generate success screen until the user edits report settings.
    if (generateStatus === "done" || generateStatus === "loading") return;
    if (!mtdFile && !uploadSessionId) return;

    const hasExistingPreview = !!(data || comparisonData || historicalData || dayBreakdownData);
    if (previewDebounceRef.current) clearTimeout(previewDebounceRef.current);
    previewDebounceRef.current = setTimeout(() => {
      if (!hasExistingPreview && previewStatus !== "invalid" && previewStatus !== "error") setPreviewStatus("loading");
      void fetchPreview();
    }, hasExistingPreview ? 300 : 0);

    const stuckTimer = window.setTimeout(() => {
      setPreviewRefreshing(false);
      setPreviewStatus((current) => {
        if (current !== "loading") return current;
        setPreviewMessage("Preview is taking too long. Check your dates above or go back to Import and re-upload.");
        return "error";
      });
    }, 90_000);

    return () => {
      if (previewDebounceRef.current) clearTimeout(previewDebounceRef.current);
      previewAbortRef.current?.abort();
      window.clearTimeout(stuckTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    step,
    platform,
    reportType,
    reportSelection,
    reportContentPrepared,
    historicalMonthCount,
    dateMode,
    customStart,
    customEnd,
    longRangeConfirmed,
    comparisonPreset,
    comparisonMetricKeys,
    dailyMetricKeys,
    dailyExcludedMetricKeys,
    comparisonPeriodA?.startIso,
    comparisonPeriodA?.endIso,
    comparisonPeriodB?.startIso,
    comparisonPeriodB?.endIso,
    historicalMonthCount,
    includePreviousMonthComparison,
    previousMonthHasFile,
    previousMonthUpdatedAt,
    previousMonthSelectionFingerprint,
    csvAlignResults,
    generateStatus,
    uploadSessionId,
    mtdFile,
    selectedCampaignsFingerprint,
    selectedAdSetsFingerprint,
    objectivesFingerprint,
    metricsFingerprint,
    showBudgetOnCover,
  ]);

  // ── Step 6: Preview + Generate (one screen) ─────────────────────────────
  async function handleGenerate() {
    if (platform === "META" && !reportTemplate.ready && !pendingGenerationRef.current) { setGenerateMessage("Choose an available report template before generating."); return; }
    if (automationCadence && (platform !== "META" || dataSourceMode !== "api" || reportType !== automationCadence || reportSelection)) {
      setGenerateMessage("Automation needs a Meta Ads API report with the chosen report type.");
      setGenerateStatus("error"); return;
    }
    const pending = pendingGenerationRef.current;
    const automationConfigAtGenerate: AutomationReportConfiguration | null = pending ? pending.config : platform === "META" && dataSourceMode === "api" ? {
      campaignNames: Array.from(selectedCampaigns), showBudget: showBudgetOnCover, includePreviousMonthComparison: reportType === "WEEKLY" && includePreviousMonthComparison,
      wizardOptions: {
        ...(reportTemplate.selection ? { reportDesign: reportTemplate.selection } : {}),
        selectedAdSets: supportsAdSetSlides(reportType) ? activeAdSetKeys(adSetGroups,selectedAdSets,selectedCampaigns) : [],
        selectedMetrics: currentSelectedMetricsPayload(),
        campaignObjectives: currentCampaignObjectivesPayload(),
        campaignMetricOverrides: currentCampaignMetricOverridesPayload(),
        csvAlignResults, comparisonMetricKeys, dailyMetricKeys, dailyExcludedMetricKeys,
      },
    } : null;
    if (!mtdFile && !uploadSessionId) return;
    if (usesFullAdWizard(platform) && (!generateStepPreviewReady || csvVerification?.status === "mismatch")) return;
    if (reportBrandingBlocksGenerate) {
      setReportBrandingError(
        "Share branding is set to show your agency name, but no agency name is saved. Add one in Account settings.",
      );
      return;
    }
    const csvMismatchAtGenerate = pending?.mismatch ?? (csvVerification?.status === "mismatch");
    const csvSkippedAtGenerate = pending?.skipped ?? (csvVerification?.status === "skipped");
    setGenerateStatus("loading");
    if (!pending) setGenerationProgress(0);
    setGenerateMessage(null);
    driveOptions.reset();
    setDriveView("collapsed");
    setDriveSaving(false);
    setDriveFolderLinkInput("");
    setDriveFolderNameInput("");
    setDriveLinkFormatError(null);
    setDriveSaveUrl(null);
    setDriveSaveError(null);
    setCopied(false);
    setShareToken(null);

    const res = pending ? null : await fetchWizardUpload(`/api/clients/${clientId}/reports`, {
      method: "POST",
      body: buildUploadFormData(
        mtdFile,
        {
          selectedCampaigns: Array.from(selectedCampaigns),
          selectedAdSets: supportsAdSetSlides(reportType) ? activeAdSetKeys(adSetGroups, selectedAdSets, selectedCampaigns) : [],
          selectedMetrics: currentSelectedMetricsPayload(),
          campaignObjectives: currentCampaignObjectivesPayload(),
          campaignMetricOverrides: currentCampaignMetricOverridesPayload(),
          // Part 3 — every campaign the Objective Confirmation step showed,
          // saved back to this client's objective memory cache once the
          // report actually generates. Only sent here, never on preview.
          confirmedCampaignObjectives: confirmedCampaignObjectivesPayload(),
          automationSample: automationCadence ? true : undefined,
          dateSelection:
            ["WEEKLY", "DAY_BREAKDOWN", "MONTHLY", "DAILY", "HISTORICAL"].includes(reportType) ? currentDateSelection() : undefined,
          reportTitle: reportSelection?metaReportTitle(reportSelection):defaultReportTitleFor(reportType),
          reportType,
          platform,
          dailyExcludedMetricKeys: reportType === "DAY_BREAKDOWN" ? dailyExcludedMetricKeys : undefined,
          dailyMetricKeys: reportType === "DAY_BREAKDOWN" ? dailyMetricKeys : undefined,
          comparisonMetricKeys: reportType === "COMPARISON" ? comparisonMetricKeys : undefined,
          comparisonPeriodA: reportType === "COMPARISON" ? comparisonPeriodA : undefined,
          comparisonPeriodB: reportType === "COMPARISON" ? comparisonPeriodB : undefined,
          historicalMonthCount: reportType === "HISTORICAL" ? historicalMonthCount : undefined,
          showBudgetPacingOnCover: showBudgetOnCover,
          includePreviousMonthComparison,
          previousMonthSelectedCampaigns: previousMonthSelectedCampaigns ?? undefined,
          csvAlignResults,
          metaHybridApiImport: apiSyncHybridImport && platform === "META",
          ...metaReachWizardFormExtra(),
        },
        uploadSessionId,
      ),
    }).catch(() => null);
    if (!res && !pending) {
      setGenerateStatus("error");
      setGenerateMessage("The connection was interrupted. Check Reports before retrying — your report may still finish in the background.");
      return;
    }
    const json = pending ? { ok: true, reportId: pending.reportId, shareToken: pending.shareToken, status: "GENERATING" } : await res?.json().catch(() => null);

    if (json?.uploadSessionExpired) {
      handleUploadSessionExpired(json.error);
      setGenerateStatus("error");
      return;
    }

    if ((!pending && !res?.ok) || !json?.ok || !json.reportId) {
      setGenerateStatus("error");
      if (json?.csvVerification) {
        setCsvVerification(json.csvVerification);
      }
      setGenerateMessage(json?.error || "Report generation failed. Please try again.");
      return;
    }

    setReportId(json.reportId);
    setDownloadUrl(`/api/reports/${json.reportId}/download`);

    let finalShareToken: string | null = json.shareToken ?? null;
    if (json.status === "GENERATING") {
      pendingGenerationRef.current = { reportId: json.reportId, shareToken: finalShareToken, config: automationConfigAtGenerate, mismatch: csvMismatchAtGenerate, skipped: csvSkippedAtGenerate };
      setGenerateMessage("Building your report — this usually takes under a minute.");
      try {
        const polled = await pollReportStatus(json.reportId, { maxAttempts: 180, onProgress: setGenerationProgress });
        finalShareToken = polled.shareToken ?? finalShareToken;
      } catch (err) {
        if (err instanceof ReportGenerationPollError && err.reason === "failed") pendingGenerationRef.current = null;
        setGenerateStatus("error");
        setGenerateMessage(
          err instanceof ReportGenerationPollError
            ? err.reason === "failed" ? err.message : `${err.message} Your report may still finish in the background.`
            : "Report generation failed. Please try again.",
        );
        return;
      }
      setGenerateMessage(null);
    }

    pendingGenerationRef.current = null;
    if (dataSourceMode !== "api") setUploadSessionId(null);
    setShareToken(finalShareToken);
    setPublishedAt(null);
    setGeneratedAt(new Date().toISOString());
    setGeneratedWithCsvMismatch(csvMismatchAtGenerate);
    setGeneratedWithCsvVerifySkipped(csvSkippedAtGenerate);
    setAutomationReportConfiguration(automationConfigAtGenerate);
    if (platform === "META") rememberCompletedImportMethod(userId, dataSourceMode);
    setGenerateStatus("done");
    persistGenerateSnapshot(
      {
        reportId: json.reportId,
        downloadUrl: `/api/reports/${json.reportId}/download`,
        shareToken: finalShareToken,
      },
      { publishedAt: null, automationReportConfiguration: automationConfigAtGenerate },
    );

  }

  /** PreviousMonthSummaryOption's "Generate Previous Month Summary Report" button — see report-data.ts's buildPreviousMonthSummaryReportData and the generate route's own PREVIOUS_MONTH_SUMMARY branch. Sends the same (data-less) mtdFile the wizard already has in state purely because the route still expects an mtdDailyCsv field; none of its rows are actually used for this report. */
  async function handleGeneratePreviousMonthSummary() {
    if (platform === "META" && !reportTemplate.ready) { setPmsError("Choose an available report template before generating."); return; }
    if (!mtdFile && !uploadSessionId) return;
    setPmsStatus("loading");
    setPmsError(null);

    const res = await fetchWizardUpload(`/api/clients/${clientId}/reports`, {
      method: "POST",
      body: buildUploadFormData(mtdFile, { platform, reportType: "PREVIOUS_MONTH_SUMMARY" }, uploadSessionId),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);

    if (json?.uploadSessionExpired) {
      handleUploadSessionExpired(json.error);
      setPmsStatus("error");
      return;
    }

    if (!res?.ok || !json?.ok || !json.reportId) {
      setPmsStatus("error");
      setPmsError(json?.error || "Report generation failed. Please try again.");
      return;
    }

    let finalShareToken: string | null = json.shareToken ?? null;
    if (json.status === "GENERATING") {
      try {
        const polled = await pollReportStatus(json.reportId);
        finalShareToken = polled.shareToken ?? finalShareToken;
      } catch (err) {
        setPmsStatus("error");
        setPmsError(
          err instanceof ReportGenerationPollError
            ? err.message
            : "Report generation failed. Please try again.",
        );
        return;
      }
    }

    if (dataSourceMode !== "api") setUploadSessionId(null);
    setPmsResult({
      reportId: json.reportId,
      downloadUrl: `/api/reports/${json.reportId}/download`,
      shareToken: finalShareToken,
    });
    setPmsStatus("done");
  }

  function handleCancelPreviousMonthSummary() {
    setPmsStatus("idle");
    setPmsError(null);
  }

  function buildClientShareMessageInput(reportUrl: string) {
    return {
      clientName,
      reportTitle: reportSelection ? metaReportTitle(reportSelection) : defaultReportTitleFor(reportType),
      reportTypeLabel: reportTypeLabel(),
      platformLabel: wizardSharePlatformLabel(),
      dateRangeLabel: driveDateRangeLabel() || "this period",
      reportUrl,
    };
  }

  async function handleCopyShareLink() {
    if (!shareToken || shareCopyInFlightRef.current) return;
    shareCopyInFlightRef.current = true;
    const fullUrl = buildShareReportAbsoluteUrl(shareToken);
    try {
      await navigator.clipboard.writeText(fullUrl);
      setShareLinkCopied(true);
      showToast("Share link copied!");
      window.setTimeout(() => setShareLinkCopied(false), 2000);
    } catch {
      showToast("Could not copy link — try again.");
    } finally {
      shareCopyInFlightRef.current = false;
    }
  }

  async function handleCopyClientShareMessage() {
    if (!shareToken || clientMessageCopyInFlightRef.current) return;
    clientMessageCopyInFlightRef.current = true;
    const reportUrl = buildShareReportAbsoluteUrl(shareToken);
    const text = buildClientReportShareMessage(buildClientShareMessageInput(reportUrl));
    try {
      await navigator.clipboard.writeText(text);
      setClientShareMessageCopied(true);
      showToast("Message copied — paste into email, Teams, or anywhere.");
      window.setTimeout(() => setClientShareMessageCopied(false), 2000);
    } catch {
      showToast("Could not copy — try again or use Share on WhatsApp.");
    } finally {
      clientMessageCopyInFlightRef.current = false;
    }
  }

  async function handleSaveToDrive(folderId: string, folderName?: string) {
    if (!reportId || driveSaving) return;
    setDriveSaving(true);
    setDriveProgress(0);
    setDriveSaveError(null);

    const res = await fetchWithTimeout(`/api/reports/${reportId}/save-to-drive`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      body: JSON.stringify({ folderId, folderName, shareByLink: driveOptions.share }),
    }, 180_000).catch(() => null);
    if (!res) {
      driveOptions.selectShare(false);
      setDriveSaving(false);
      setDriveSaveError("Saving could not be confirmed. Check the report and Drive folder before retrying. Your report is still available here.");
      return;
    }
    const json = await readOperationResponse(res, setDriveProgress).catch(() => null);

    if (!res.ok || typeof json?.url !== "string") {
      driveOptions.selectShare(false);
      setDriveSaving(false);
      setDriveSaveError(typeof json?.message === "string" ? json.message : typeof json?.error === "string" ? json.error : `Drive save could not be completed. Check the saved report before retrying.`);
      return;
    }

    setDriveProgress(100);
    driveOptions.reset();
    driveOptions.recordSave(json.shareByLink === true);
    setDriveSaveUrl(json.url);
    // json.folderName is whatever the user typed, or the server's
    // DEFAULT_DRIVE_FOLDER_NAME fallback if they left it blank — never a
    // raw folder id (see the "Folder name" field below).
    const nextFolder = folderId === "root" ? rememberedFolder : { id: folderId, name: typeof json.folderName === "string" ? json.folderName : folderName ?? "Drive Folder" };
    setRememberedFolder(nextFolder);
    setDriveFolderLinkInput("");
    setDriveFolderNameInput("");
    setDriveSaving(false);
    setDriveView("success");
    if (downloadUrl) {
      persistGenerateSnapshot(
        { reportId, downloadUrl, shareToken },
        { driveView: "success", driveSaveUrl: json.url, rememberedFolder: nextFolder },
      );
    }
  }

  /** Reuse the saved destination only if the user selected folder mode. */
  function handleSaveButtonClick() {
    if (!driveOptions.folder) {
      void handleSaveToDrive("root");
    } else if (driveView === "editing") {
      handleSaveToFolderLink();
    } else if (rememberedFolder) {
      // Already has a name from last time — no need to ask again.
      void handleSaveToDrive(rememberedFolder.id, rememberedFolder.name);
    } else {
      setDriveSaveError(null);
      setDriveView("editing");
    }
  }

  /** "Save to this folder" in the paste-a-link input — extracts and validates the id client-side first, so an obviously-wrong paste never even hits the network. */
  function handleSaveToFolderLink() {
    const folderId = extractDriveFolderIdFromLink(driveFolderLinkInput);
    if (!folderId) {
      setDriveLinkFormatError(
        "That doesn't look like a Google Drive folder link. Paste a link like https://drive.google.com/drive/folders/1ABC123xyz",
      );
      return;
    }
    setDriveLinkFormatError(null);
    void handleSaveToDrive(folderId, driveFolderNameInput.trim());
  }

  async function handleCopyLink() {
    if (!driveSaveUrl) return;
    try {
      await navigator.clipboard.writeText(driveSaveUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Could not copy the Drive link. Try again or open the saved report in Drive.");
    }
  }


  /** B3's "Generate Another Report for [Client Name]" — a full reset back to Step 1 for the same client, without leaving the wizard (no trip through My Clients). */
  function handleGenerateAnother() {
    setActiveSetup(null);
    setMissingChoices(false);
    setMetricNotice("");
    setSetupNotice("");
    setSetupMessage("");
    pendingView.current = null;
    freshLabels.current = {};
    window.history.replaceState(window.history.state, "", wizardReportResumeUrl(window.location.href, null));
    setScheduleSaved(false);
    setUploadSessionRecovery(null);
    setReanalyzeSessionStatus("idle");
    setCsvVerification(null);
    setCsvAlignResults(false);
    csvAlignAttemptedRef.current = null;
    if (previewDebounceRef.current) {
      clearTimeout(previewDebounceRef.current);
      previewDebounceRef.current = null;
    }
    resetMetricsState();
    resetPreviewState();
    setHistoricalMonthCount(3);
    automationMetricsRestored.current = false;
    setAutomationReportConfiguration(null);
    const initial = automationCadence ? {selectedPlatformCard:"META" as const,wizardKind:"ads" as const,platformPickerExpanded:false,hasSavedPlatformPreference:true} : readInitialPlatformPickerState(showTikTokOption);
    setSelectedPlatformCard(initial.selectedPlatformCard);
    setWizardKind(initial.wizardKind);
    setPlatformPickerExpanded(initial.platformPickerExpanded);
    setHasSavedPlatformPreference(initial.hasSavedPlatformPreference);
    setMtdFile(null);
    setUploadSessionId(null);
    setAnalyzeStatus("idle");
    setAnalyzeErrors([]);
    setAnalyzeMessage(null);
    setMismatchWarning(false);
    setDetectedPlatform(null);
    setPlatform("META");
    setDataSourceMode(automationCadence ? "api" : readRecentImportMethod(userId, apiSyncEnabled) ?? defaultWizardImportMethod({apiAvailable:apiSyncEnabled,metaConfigured,metaConnected:providerStatus.metaConnected,adAccountId:linkedMetaAdAccountId}));
    setApiSyncStatus("idle");
    setApiSyncError(null);
    setApiSyncHybridImport(false);

    setCampaigns([]);
    setSelectedCampaigns(new Set());
    setCampaignSearch("");
    setExpandedCsvExtras(new Set());
    setAdSetGroups([]);
    setNewAdSetKeys(new Set());
    setSelectedAdSets(new Set());
    setExpandedCampaigns(new Set());

    setCampaignObjectives(new Map());
    setTouchedObjectiveCampaigns(new Set());

    setPerCampaignMetrics(new Map());
    setPerCampaignAvailablePool(new Map());
    setMetricsStatus("idle");
    metricsFetchedKeyRef.current = null;
    metricsFetchInFlightRef.current = null;
    setMetricsFetchedForSelection(null);
    setPerCampaignMinWarning(null);
    setCampaignRequiresConfirmation(new Map());

    setDateBounds(null);
    setWeeklyOptions(null);
    setMtdRange(null);
    setDateMode(automationCadence === "MONTHLY" ? "custom" : "last7");
    const month = automationCadence === "MONTHLY" ? previousCompleteMonth(new Date(),clientTimezone,automationSettings?.monthsBack) : null;
    setCustomStart(month?.startIso ?? "");
    setCustomEnd(month?.endIso ?? "");
    setCustomRangeError(null);
    setLongRangeConfirmed(false);
    setReportType(automationCadence ?? "WEEKLY");
    setReportSelection(null);setReportContentPrepared(false);
    const prefs = readClientWizardPreferences(clientId);
    setShowBudgetOnCover(typeof prefs?.showBudgetOnCover === "boolean" ? prefs.showBudgetOnCover : false);
    setComparisonPreset("thisWeek");
    const periods = comparisonPresetPeriods("thisWeek", new Date(), clientTimezone);
    setComparisonPeriodA(periods.periodA);
    setComparisonPeriodB(periods.periodB);
    setMonthComparisonOptions(null);

    setPreviewStatus("idle");
    setPreviewErrors([]);
    setPreviewMessage(null);
    setPreviewKind("normal");
    setData(null);
    setComparisonData(null);
    resetGenerateState();
    clearWizardGenerateSnapshot(clientId);
    setStep(1);
    setVisitedSteps(new Set([1]));
  }

  const wizardLeaveGuardActive = !scheduleSaved &&
    step >= 2 && step <= 4 && generateStatus !== "done" && generateStatus !== "loading";

  function requestWizardLeave(href: string) {
    wizardLeaveConfirmed.current = false;
    setPendingLeaveHref(href);
  }

  function cancelWizardLeave() {
    setPendingLeaveHref(null);
  }

  function confirmWizardLeave() {
    const href = pendingLeaveHref;
    setPendingLeaveHref(null);
    if (href === "/clients") {
      wizardLeaveConfirmed.current = true;
      window.location.assign(href);
    } else if (href) router.push(href);
  }

  const spanDays = customSpanDays();
  const needsLongRangeConfirm =
    !reportSelection && reportType === "WEEKLY" &&
    dateMode === "custom" &&
    spanDays !== null &&
    spanDays > 7 &&
    !customRangeError &&
    !longRangeConfirmed;
  const weeklyRangeIso = currentWeeklyRangeIso();

  /**
   * B2 Section 1's report summary card content (Fix 1) — no longer a single
   * "N campaigns · Week: ... · MTD: ..." string: the campaign count is
   * dropped entirely, and each remaining piece becomes its own labelled
   * "Label: value" line, varying by report type.
   */
  function reportTypeLabel(): string {
    if (recoveredReport) return recoveredReport.title ?? wizardReportTypePickerLabel(recoveredReport.reportType);
    if(reportSelection)return metaReportTitle(reportSelection);
    if (previewKind === "comparison" || reportType === "COMPARISON") {
      return wizardReportTypePickerLabel("COMPARISON");
    }
    if (previewKind === "historical" || reportType === "HISTORICAL") {
      return wizardReportTypePickerLabel("HISTORICAL");
    }
    if (previewKind === "dayBreakdown" || reportType === "DAY_BREAKDOWN") {
      return wizardReportTypePickerLabel("DAY_BREAKDOWN");
    }
    return wizardReportTypePickerLabel(reportType);
  }

  /** Summary card label for the weekly/custom date line — avoids calling a 10-day custom pick a "week". */
  function weeklyPeriodSummaryLabel(): string {
    if (dateMode === "custom") {
      const days = customSpanDays();
      if (days !== null && days !== 7) return `Report period (${days} day${days === 1 ? "" : "s"})`;
      return "Report period";
    }
    return "Week period";
  }

  /** Confirmed date line shown before Generate — makes the reporting window explicit. */
  function reportPeriodConfirmationLine(): string | null {
    if (reportType === "WEEKLY" && weeklyRangeIso && mtdRange) {
      return null;
    }
    if (previewKind === "comparison" && comparisonData) {
      return `Your comparison report will cover Period A (${comparisonData.periodALabel}) vs Period B (${comparisonData.periodBLabel}).`;
    }
    if (previewKind === "historical" && historicalData) {
      return `Your historical report will cover ${historicalData.monthsLabel}.`;
    }
    if (previewKind === "dayBreakdown" && dayBreakdownData) {
      return `Your day-by-day report will cover ${dayBreakdownData.rangeLabel}.`;
    }
    if (reportType === "MONTHLY" || reportType === "DAILY") {
      try {
        const range = selectedSinglePeriod(reportType, currentDateSelection(), new Date(), clientTimezone)!;
        return `Your ${reportType === "MONTHLY" ? "monthly" : "daily"} report will cover ${formatIsoRange(range)}.`;
      } catch { return "Choose a valid report period."; }
    }
    if (reportType === "DAY_BREAKDOWN" && weeklyRangeIso) {
      return `Your day breakdown will cover ${formatIsoRange(weeklyRangeIso)}.`;
    }
    return null;
  }

  /** Weekly Generate step — bullet list for confirmed period (see wizard-i18n lead line). */
  function reportPeriodConfirmationBullets(): string[] | null {
    if (reportType !== "WEEKLY" || !weeklyRangeIso || !mtdRange) return null;
    const copy = wizardCopy(locale);
    const items = [
      `${formatIsoRange(weeklyRangeIso)} ${copy.confirmedPeriodWeeklyWeekSuffix}`,
      `${copy.confirmedPeriodWeeklyMtdPrefix} ${formatIsoRange(mtdRange)}`,
    ];
    if (previewKind === "normal" && data?.chart) {
      items.push(copy.confirmedPeriodWeeklyChart);
    }
    return items;
  }

  function wizardSharePlatformLabel(): string {
    if (platform === "GOOGLE") return "Google Ads";
    if (platform === "TIKTOK") return "TikTok Ads";
    return sharePlatformBadge(platform).label;
  }

  /** "Ready to generate" summary card's Campaigns line — the actual campaigns that will appear in the generated report, not the wizard's own selectedCampaigns Set (which is empty for the Google Ads flow, since it has no campaign-selection step). */
  function summaryCampaignNames(): string[] {
    if (previewKind === "comparison" && comparisonData) return comparisonData.campaigns.map((c) => c.campaignName);
    if (previewKind === "historical" && historicalData) {
      return Array.from(new Set(historicalData.slides.map((s) => s.campaignName))).sort();
    }
    if (previewKind === "dayBreakdown" && dayBreakdownData) {
      return [`${dayBreakdownData.dayCount} day${dayBreakdownData.dayCount === 1 ? "" : "s"} with spend`];
    }
    if (data) return data.campaignSlides.map((s) => s.campaignName);
    return campaigns.filter((name) => selectedCampaigns.has(name));
  }

  const generateStepPreviewReady = useMemo(() => {
    if (!usesFullAdWizard(platform)) return true;
    if ((reportSelection&&!reportContentPrepared) || reportContentBusy || previousMonthUploading || previewStatus === "invalid" || previewStatus === "error") return false;
    if (previewStatus === "loading" || previewRefreshing) return false;
    return !!(data || comparisonData || historicalData || dayBreakdownData);
  }, [
    platform,
    previewStatus,
    previewRefreshing,
    previousMonthUploading,
    reportContentBusy,
    reportSelection,
    reportContentPrepared,
    data,
    comparisonData,
    historicalData,
    dayBreakdownData,
  ]);

  const historicalMonthLabels = useMemo(
    () => { try { return historicalPeriods(historicalMonthCount, dateMode === "custom" ? customEnd.slice(0, 7) : undefined, dateMode === "custom", new Date(), clientTimezone).map(m => m.fullMonthLabel); } catch { return []; } },
    [historicalMonthCount, clientTimezone, dateMode, customEnd],
  );

  const coverBudgetPacingWarning = useMemo(() => {
    if (previewKind !== "normal" || !data) return null;
    return budgetPacingWarning(data.mtdSpendTotal, clientMonthlyBudget, showBudgetOnCover);
  }, [previewKind, data, clientMonthlyBudget, showBudgetOnCover]);

  const coverBudgetPreviewLine = useMemo(() => {
    if (previewKind !== "normal" || !data) return null;
    return buildBudgetCoverPreview(data.mtdSpendTotal, clientMonthlyBudget, currencySymbol, clientTimezone, new Date(), data.calculationContext?.combinedRange.startIso.slice(0, 7));
  }, [previewKind, data, clientMonthlyBudget, currencySymbol, clientTimezone]);

  async function handleShowBudgetOnCoverChange(next: boolean) {
    acknowledgePostGenerateEdit();
    const previous = showBudgetOnCover;
    setShowBudgetOnCover(next);
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        cover: {
          ...prev.cover,
          budgetSummary: buildBudgetSummary(prev.mtdSpendTotal, clientMonthlyBudget, currencySymbol, {
            showOnCover: next,
            timezone: clientTimezone,
            reportMonthIso: prev.calculationContext?.combinedRange.startIso.slice(0, 7),
          }),
        },
      };
    });
    setBudgetToggleSaving(true);
    try {
      const res = await fetch(`/api/clients/${clientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ showBudgetPacingOnCover: next }),
      });
      if (!res.ok) {
        setShowBudgetOnCover(previous);
        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            cover: {
              ...prev.cover,
              budgetSummary: buildBudgetSummary(prev.mtdSpendTotal, clientMonthlyBudget, currencySymbol, {
                showOnCover: previous,
                timezone: clientTimezone,
                reportMonthIso: prev.calculationContext?.combinedRange.startIso.slice(0, 7),
              }),
            },
          };
        });
        showToast("Couldn't save cover budget preference.", "error");
      }
    } catch {
      setShowBudgetOnCover(previous);
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          cover: {
            ...prev.cover,
            budgetSummary: buildBudgetSummary(prev.mtdSpendTotal, clientMonthlyBudget, currencySymbol, {
              showOnCover: previous,
              timezone: clientTimezone,
              reportMonthIso: prev.calculationContext?.combinedRange.startIso.slice(0, 7),
            }),
          },
        };
      });
      showToast("Couldn't save cover budget preference.", "error");
    } finally {
      setBudgetToggleSaving(false);
    }
  }

  function retryPreview() {
    setPreviewMessage(null);
    setPreviewErrors([]);
    setPreviewStatus("loading");
    void fetchPreview();
  }

  function handleGenerateStepPrimary() {
    if (previewStatus === "error") {
      retryPreview();
      return;
    }
    void handleGenerate();
  }

  function driveDateRangeLabel(): string {
    if (recoveredReport) return recoveredReport.range;
    if (reportSelection && customStart && customEnd) return formatIsoRange({startIso: customStart, endIso: customEnd});
    if (previewKind === "comparison" && comparisonData) return `${comparisonData.periodALabel} vs ${comparisonData.periodBLabel}`;
    if (previewKind === "historical" && historicalData) return historicalData.monthsLabel;
    if (previewKind === "dayBreakdown" && dayBreakdownData) return dayBreakdownData.rangeLabel;
    if ((reportType === "WEEKLY" || reportType === "DAY_BREAKDOWN") && weeklyRangeIso) return formatIsoRange(weeklyRangeIso);
    if (reportType === "MONTHLY" || reportType === "DAILY") {
      try { return formatIsoRange(selectedSinglePeriod(reportType, currentDateSelection(), new Date(), clientTimezone)!); }
      catch { return ""; }
    }
    if (mtdRange) return formatIsoRange(mtdRange);
    return "";
  }

  /** Report Summary card's "Estimated slides" line: cover (1) + one slide per campaign + one slide per selected ad set + the MTD chart (1) + the combined-total table (1) + the metric guide (1) — matches the actual slide types the PPTX generator emits for a normal (non-comparison) report. Comparison reports have their own different slide shape (no ad set/chart/table/guide slides), so this only counts the cover + one slide per compared campaign there. */
  function estimatedSlideCount(): number {
    if (recoveredReport) return 0;
    if (previewKind === "comparison") {
      return 1 + (comparisonData?.campaigns.filter(c => (c.metricsA.spend.value > 0 || c.metricsB.spend.value > 0)).length ?? summaryCampaignNames().length) + (comparisonData?.campaigns.filter(c => (c.metricsA.spend.value > 0 || c.metricsB.spend.value > 0) && c.narrative).length ?? 0) + comparisonSummaryPages(comparisonData?.campaigns ?? []).length + 1 + (comparisonData?.campaigns.filter(c => (c.metricsA.spend.value > 0 || c.metricsB.spend.value > 0)).reduce((sum, campaign) => sum + paginateComparisonMetrics(campaign.additionalMetrics ?? []).length, 0) ?? 0);
    }
    if (previewKind === "historical" && historicalData) {
      const extra=historicalData.metaContent?.pages.length??0;
      if(historicalData.metaContent?.includeStandard===false)return 2+extra;
      if (historicalData.isPaused) return 3+extra;
      const monthlySlides = [...historicalData.slides, ...(historicalData.adSetSlides ?? [])];
      const continuation = monthlySlides.reduce((sum, slide) => sum + paginateExtraMetrics((slide.additionalMetricsSlide ?? []).filter(Boolean)).length, 0);
      return 1 + monthlySlides.length + continuation + (historicalData.monthlyCharts?.length ?? 0) + (historicalData.comparisonRows.length ? 1 : 0) + 1 + extra;
    }
    if (previewKind === "dayBreakdown" && dayBreakdownData) {
      return dayBreakdownData.isPaused ? 3 : 1 + 1 + dailyMainTablePages(dayBreakdownData).length + (dayBreakdownData.presentation?.summaryPages.length ?? 0);
    }
    if (data) {
      const extra=data.metaContent?.pages.length??0;
      if(data.metaContent?.includeStandard===false)return 2+extra;
      const slides = [...data.campaignSlides, ...data.adSetSlides];
      const continuation = slides.reduce((sum, slide) => sum + paginateExtraMetrics((slide.additionalMetricsSlide ?? []).filter(Boolean)).length, 0);
      return 1 + (data.isPaused ? 1 : slides.length + continuation) + (data.chart ? 1 : 0) + 1 + 1 + extra;
    }
    return 1 + summaryCampaignNames().length + (supportsAdSetSlides(reportType) ? activeAdSetKeys(adSetGroups, selectedAdSets, selectedCampaigns).length : 0) + 1 + 1 + 1;
  }

  /** B3's friendly Drive link label, shown in place of the raw URL. */
  function driveDisplayLabel(): string {
    const range = driveDateRangeLabel();
    return `📊 ${clientName} — ${reportTypeLabel()}${range ? " " + range : ""}`;
  }

  const importPipelineLabel =
    dataSourceMode === "api"
      ? apiSyncStatus === "loading"
        ? "Syncing from API…"
        : analyzeStatus === "loading"
          ? "Analyzing campaigns…"
          : null
      : null;

  return {
    setup: { enabled:allowSetup, candidate, active:activeSetup, message:setupMessage, notice:setupNotice,
      metricNotice, missingChoices, confirm:()=>setMissingChoices(false), save:saveSetup, discard:discardSetup,
      resume:useCandidate, startFresh: handleGenerateAnother },
    automationScheduleId, automationCadence, automationSettings, automationReportConfiguration,
    markScheduleSaved: () => setScheduleSaved(true),
    schedulingDateSelection: currentDateSelection,
    schedulingConfiguration: () => ({
      campaignNames: Array.from(selectedCampaigns), showBudget: showBudgetOnCover, includePreviousMonthComparison: reportType === "WEEKLY" && includePreviousMonthComparison,
      wizardOptions: {
        ...(reportTemplate.selection ? {reportDesign: reportTemplate.selection} : {}),
        selectedAdSets: supportsAdSetSlides(reportType) ? activeAdSetKeys(adSetGroups,selectedAdSets,selectedCampaigns) : [],
        selectedMetrics: currentSelectedMetricsPayload(), campaignObjectives: currentCampaignObjectivesPayload(),
        campaignMetricOverrides: currentCampaignMetricOverridesPayload(), comparisonMetricKeys, dailyMetricKeys, dailyExcludedMetricKeys, csvAlignResults,
      },
    }),
    clientId,
    clientName,
    linkedMetaAdAccountId,
    linkedMetaAdAccountName,
    selectedApiAdAccountId,
    setSelectedApiAdAccountId,
    clientTimezone,
    clientCurrency,
    updateApiTimezone,
    currencySymbol,
    hasGoogleDriveConnected,
    driveConnection, driveSwitching, driveSwitchError, handleUseSharedDrive,
    clientTemplate,
    reportDesign: reportTemplate.selection,
    reportDesignReady: reportTemplate.ready,
    reportTemplates: reportTemplate.templates,
    reportTemplatesLoaded: reportTemplate.loaded,
    reportTemplatesLoading: reportTemplate.loading,
    reportTemplatesError: reportTemplate.error,
    refreshReportTemplates: reportTemplate.refresh,
    chooseReportDesign,
    metaConnected: providerStatus.metaConnected,
    metaConnectedName: providerStatus.metaConnectedName,
    metaConfigured,
    apiSyncEnabled,
    metaConnectError: searchParams.get("meta_ads_error"),
    googleAdsConfigured,
    googleAdsConnected: providerStatus.googleAdsConnected,
    tiktokConfigured,
    tiktokConnected: providerStatus.tiktokConnected,
    hasGa4Property,
    ga4Connected: providerStatus.ga4Connected,
    showTikTokOption,
    clientMonthlyBudget,
    wizardKind,
    setWizardKind,
    step,
    setStep,
    visitedSteps,
    canNavigateProgress,
    navigateProgress,
    platformPickerExpanded,
    setPlatformPickerExpanded,
    hasSavedPlatformPreference,
    selectedPlatformCard,
    choosePlatform,
    chooseWebsitePlatform,
    dataSourceMode,
    hasSavedImportSource,
    handleDataSourceModeChange,
    mtdFile,
    handleMtdFileSelected,
    metaManualReferenceCsvFile,
    handleMetaManualReferenceCsvSelected,
    metaManualReferenceCsvText,
    uploadSessionId,
    apiSyncStatus,
    setApiSyncStatus,
    apiSyncError,
    setApiSyncError,
    apiSyncHybridImport,
    metaSyncDiagnostics,
    analyzeStatus,
    analyzeErrors,
    analyzeMessage,
    handleAnalyze,
    handleImportContinue,
    ensureObjectivesForSelection,
    showImportContinue: false,
    handleApiSynced,
    handleApiSyncStart,
    handleApiAccountChange,
    handleApiProfileSelection,
    handleMismatchContinueAnyway,
    handleMismatchGoBack,
    mismatchWarning,
    detectedPlatform,
    platform,
    continueStatus,
    pmsStatus,
    pmsError,
    pmsResult,
    handleGeneratePreviousMonthSummary,
    handleCancelPreviousMonthSummary,
    campaigns,
    campaignSpend,
    detailCampaigns,
    zeroSpendCampaigns,
    campaignSpendLabel,
    campaignSpendLoading,
    selectedCampaigns,
    setSelectedCampaigns,
    selectedCampaignsKey,
    campaignSearch,
    setCampaignSearch,
    toggleCampaign,
    selectAllCampaigns,
    adSetGroups,
    metaCsvExportProfile,
    selectedAdSets,
    newAdSetKeys,
    expandedCampaigns,
    toggleCampaignExpanded,
    toggleAdSet,
    selectAllAdSetsForCampaign,
    deselectAllAdSetsForCampaign,
    handleCampaignsContinue,
    metricsStatus,
    metricsFetchedForSelection,
    campaignObjectives,
    campaignObjectiveConfidence,
    campaignRequiresConfirmation,
    campaignCsvResultTypes,
    touchedObjectiveCampaigns,
    setCampaignObjective,
    objectiveConfidenceBadge,
    hasBlockingObjectives,
    perCampaignMetrics,
    perCampaignAvailablePool,
    perCampaignMinWarning,
    removeCampaignMetric,
    addCampaignMetric,
    campaignAvailableMetrics,
    objectiveAccent,
    handleMetricsContinue,
    csvDateGuidance,
    csvWarningDismissed,
    setCsvWarningDismissed,
    setCsvDateGuidance,
    setMtdFile,
    setUploadSessionId,
    setReportContentBusy,
    reportContentBusy,
    reportSelection,handleReportSelectionChange,reportContentPrepared,
    onReportContentReady: (id: string) => {if(id!==uploadSessionId){setUploadSessionId(id);resetPreviewState();resetGenerateState();}setReportContentPrepared(true);},
    previousMonthHasFile,
    setPreviousMonthHasFile,
    previousMonthUpdatedAt,
    setPreviousMonthUpdatedAt,
    previousMonthUploading,
    setPreviousMonthUploading,
    onPreviousMonthSettingsChanged: () => setPreviewRefreshing(true),
    previousMonthCampaigns,
    setPreviousMonthCampaigns,
    previousMonthSelectedCampaigns,
    setPreviousMonthSelectedCampaigns,
    previousMonthCampaignSpend,
    setPreviousMonthCampaignSpend,
    includePreviousMonthComparison,
    setIncludePreviousMonthComparison,
    previousMonthComparisonReady,
    dateBounds,
    weeklyOptions,
    mtdRange,
    dateMode,
    setDateMode,
    editDateMode,
    customStart,
    setCustomStart,
    editCustomStart,
    customEnd,
    setCustomEnd,
    editCustomEnd,
    customRangeError,
    setCustomRangeError,
    longRangeConfirmed,
    setLongRangeConfirmed,
    reportType,
    handleReportTypeChange,
    comparisonPreset,
    comparisonMetricKeys,
    dailyMetricKeys,
    dailyExcludedMetricKeys,
    toggleDailyBaseMetric: (key: string) => {
      const metrics = dailyBaseMetrics([...selectedCampaigns].flatMap(name => { const objective = campaignObjectives.get(normalizeCampaignName(name)); return objective ? [objective] : []; }));
      if (!metrics.some(metric => metric.key === key)) return;
      if (!dailyMetricIsExcluded(key,dailyExcludedMetricKeys) && metrics.filter(metric => !dailyMetricIsExcluded(metric.key,dailyExcludedMetricKeys)).length <= 1) { showToast("Keep at least one main daily metric."); return; }
      acknowledgePostGenerateEdit();
      setDailyExcludedMetricKeys(previous => { const expanded = expandDailyExclusions(previous,metrics); return expanded.includes(key) ? expanded.filter(item => item !== key) : metrics.filter(metric => !dailyMetricIsExcluded(metric.key,expanded)).length > 1 ? [...expanded,key] : expanded; });
    },
    dailyOptionalMetrics: dailyOptionalMetrics(selectedMetricHeaders(metricHeaderProfile,selectedCampaigns), [...selectedCampaigns].flatMap(name => { const objective = campaignObjectives.get(normalizeCampaignName(name)); return objective ? [objective] : []; })),
    toggleDailyMetric: (key: string) => { acknowledgePostGenerateEdit(); setDailyMetricKeys(previous => previous.includes(key) ? previous.filter(item => item !== key) : previous.length < MAX_TOTAL_METRICS ? [...previous, key] : previous); },
    comparisonOptionalMetrics: comparisonOptionalMetrics(selectedMetricHeaders(metricHeaderProfile,selectedCampaigns), platform).filter(metric => ![...selectedCampaigns].length || ![...selectedCampaigns].every(name => { const objective = campaignObjectives.get(normalizeCampaignName(name)); return objective ? isComparisonCoreMetric(metric, objective.resultLabel, objective.costLabel) : false; })),
    toggleComparisonMetric: (key: string) => { acknowledgePostGenerateEdit(); setComparisonMetricKeys(previous => previous.includes(key) ? previous.filter(item => item !== key) : previous.length < MAX_TOTAL_METRICS ? [...previous, key] : previous); },
    handleComparisonPresetSelect,
    comparisonPeriodA,
    comparisonPeriodB,
    updateComparisonPeriodA,
    updateComparisonPeriodB,
    historicalMonthCount,
    setHistoricalMonthCount,
    editHistoricalMonthCount,
    monthComparisonOptions,
    monthComparisonCoverage,
    dailyRange,
    hasAdLevelCsv,
    previewStatus,
    previewErrors,
    previewMessage,
    previewKind,
    data,
    comparisonData,
    historicalData,
    dayBreakdownData,
    showBudgetOnCover,
    handleShowBudgetOnCoverChange,
    budgetToggleSaving,
    coverBudgetPacingWarning,
    coverBudgetPreviewLine,
    agencyName,
    reportBrandingMode,
    reportBrandingError,
    reportBrandingBlocksGenerate,
    initialAgencyName,
    initialReportBrandingMode,
    initialShowAgencyNameOnCover,
    generateStatus,
    generateMessage,
    handleGenerate,
    handleGenerateStepPrimary,
    retryPreview,
    recheckRecovery: (incidentId: string) => fetchPreview({ recoveryIncidentId: incidentId }),
    generatedWithCsvMismatch,
    generatedWithCsvVerifySkipped,
    reportId,
    downloadUrl,
    publishedAt,
    shareToken,
    setShareToken,
    rememberedFolder,
    driveView,
    setDriveView,
    driveOptions, driveSaving, driveProgress, generationProgress,
    driveFolderLinkInput,
    setDriveFolderLinkInput,
    driveFolderNameInput,
    setDriveFolderNameInput,
    driveLinkFormatError,
    driveSaveUrl,
    setDriveSaveUrl,
    driveSaveError,
    setDriveSaveError,
    setDriveLinkFormatError,
    persistGenerateSnapshot,
    copied,
    handleCopyShareLink,
    handleCopyClientShareMessage,
    clientShareMessageCopied,
    shareLinkCopied,
    generatedAt,
    handleSaveButtonClick,
    handleSaveToFolderLink,
    handleCopyLink,
    handleGenerateAnother,
    recoveredReport,
    resumeBootstrapping,
    spanDays,
    needsLongRangeConfirm,
    weeklyRangeIso,
    reportTypeLabel,
    weeklyPeriodSummaryLabel,
    reportPeriodConfirmationLine,
    reportPeriodConfirmationBullets,
    wizardSharePlatformLabel,
    wizardLeaveGuardActive,
    wizardLeaveConfirmed,
    pendingLeaveHref,
    requestWizardLeave,
    cancelWizardLeave,
    confirmWizardLeave,
    handleRetryAnalyze,
    summaryCampaignNames,
    historicalMonthLabels,
    estimatedSlideCount,
    driveDateRangeLabel,
    driveDisplayLabel,
    formatIso,
    formatIsoRange,
    formatSummaryRange,
    ADD_FROM_CSV_VISIBLE,
    ADSET_CHIP_CLASS,
    MIN_SELECTED_METRICS,
    MAX_METRICS_PER_SLIDE,
    MAX_TOTAL_METRICS,
    OBJECTIVE_DROPDOWN_OPTIONS,

    expandedCsvExtras,
    setExpandedCsvExtras,
    uploadSessionRecovery,
    reanalyzeSessionStatus,
    handleReanalyzeSession,
    previewRefreshing,
    generateStepPreviewReady,
    importPipelineLabel,
    csvVerification,
  };
}
