"use client";

import { useEffect, useId, useState } from "react";
import { useWizardContext } from "../wizard-context";
import {
  campaignCsvSummaryHasWizardSignal,
  csvResultTypeMatchesDetection,
  expectedResultLabelsFromCsvSummary,
  type CampaignCsvResultTypeSummary,
} from "@/lib/nre/campaign-csv-result-type";
import type { WizardCopy } from "@/lib/wizard-i18n";
import { normalizeCampaignName } from "@/lib/nre/objective";
import { supportsAdSetSlides } from "@/lib/nre/ad-set-slide-preferences";
import { META_CAMPAIGNS_TABLE_ADSET_SKIP_HINT } from "@/lib/nre/meta-csv-export-profile";
import { AdSetSlidePicker } from "../ui/ad-set-slide-picker";
import { CampaignObjectiveReview } from "../ui/campaign-objective-review";
import { ObjectivePicker } from "../ui/objective-picker";
import { CsvDateGuidanceBanner } from "../ui/csv-date-guidance-banner";
import { WizardStickyFooter } from "../ui/wizard-sticky-footer";
import { WizardStepHelp } from "../ui/wizard-step-help";
import { useWizardCopy } from "@/hooks/use-wizard-copy";
import { wizardStepLabel } from "@/lib/wizard-i18n";
import { useSiteTheme } from "@/components/site-theme-provider";

/** One-line CSV Result type ↔ objective status (Campaigns step). */
function csvObjectiveStatusLine(
  copy: WizardCopy,
  csvSummary: CampaignCsvResultTypeSummary,
  detectedLabel: string,
  csvAlign: boolean | null,
  useResultIndicatorHeading: boolean,
): string {
  const heading =
    csvSummary.distinct.length > 1
      ? useResultIndicatorHeading
        ? copy.csvResultIndicatorsHeading
        : copy.csvResultTypesHeading
      : useResultIndicatorHeading
        ? copy.csvResultIndicatorHeading
        : copy.csvResultTypeHeading;

  if (csvSummary.distinct.length === 1) {
    if (csvAlign === true && detectedLabel) {
      if (useResultIndicatorHeading && csvSummary.primary) {
        return `${heading}: ${csvSummary.primary} → ${detectedLabel} ✓ ${copy.csvResultTypeMatch}`;
      }
      return `${heading} → ${detectedLabel} ✓ ${copy.csvResultTypeMatch}`;
    }
    if (csvAlign === false) {
      const mismatch =
        csvSummary.expectedResultLabel && detectedLabel
          ? copy.csvResultTypeMismatch(csvSummary.expectedResultLabel, detectedLabel)
          : copy.csvResultTypeMismatch("—", detectedLabel || "—");
      return `${heading} ✗ ${mismatch}`;
    }
    const entry = csvSummary.entries[0];
    if (entry?.expectedResultLabel) {
      return `${heading}: ${entry.resultType} → ${entry.expectedResultLabel}`;
    }
    return `${heading}: ${csvSummary.primary ?? "—"}`;
  }

  const maps = csvSummary.entries
    .map((e) => (e.expectedResultLabel ? `${e.resultType} → ${e.expectedResultLabel}` : e.resultType))
    .join(", ");
  if (csvAlign === true) {
    return `${heading}: ${maps} ✓ ${copy.csvResultTypeMatch}`;
  }
  if (csvAlign === false) {
    return `${heading}: ${maps} ✗ ${copy.csvResultTypeMismatchMulti(
      expectedResultLabelsFromCsvSummary(csvSummary).join(", ") || "—",
      detectedLabel || "—",
    )}`;
  }
  return `${heading}: ${maps}`;
}

export function WizardCampaignsStep() {
  const w = useWizardContext();
  const [zeroSpendExpanded, setZeroSpendExpanded] = useState(false);
  const zeroSpendListId = useId();
  const copy = useWizardCopy();
  const { locale } = useSiteTheme();
  const stepActive = w.step === 2;
  const zeroSpendSet = new Set(w.zeroSpendCampaigns);
  const selectionKey = w.selectedCampaignsKey();
  const objectivesReady = !!w.reportSelection || w.metricsFetchedForSelection === selectionKey;
  const selectedCount = w.selectedCampaigns.size;

  const ensureObjectives = w.ensureObjectivesForSelection;
  useEffect(() => {
    if (w.reportSelection || !stepActive || selectedCount === 0) return;
    if (objectivesReady) return;
    void ensureObjectives(selectionKey);
  }, [stepActive, selectionKey, selectedCount, objectivesReady, ensureObjectives,w.reportSelection]);

  if (!stepActive) return null;

  const {
    ADSET_CHIP_CLASS,
    OBJECTIVE_DROPDOWN_OPTIONS,
    adSetGroups,
    metaCsvExportProfile,
    campaignCsvResultTypes,
    campaignObjectiveConfidence,
    campaignObjectives,
    campaignRequiresConfirmation,
    campaignSearch,
    campaigns,
    csvDateGuidance,
    csvWarningDismissed,
    deselectAllAdSetsForCampaign,
    expandedCampaigns,
    handleCampaignsContinue,
    hasBlockingObjectives,
    campaignSpendLabel,
    campaignSpendLoading,
    selectAllCampaigns,
    metricsStatus,
    objectiveConfidenceBadge,
    selectAllAdSetsForCampaign,
    selectedAdSets,
    selectedCampaigns,
    setCampaignObjective,
    setCampaignSearch,
    setCsvDateGuidance,
    setCsvWarningDismissed,
    setMtdFile,
    setStep,
    setUploadSessionId,
    toggleAdSet,
    toggleCampaign,
    toggleCampaignExpanded,
    touchedObjectiveCampaigns,
  } = w;

  const useResultIndicatorHeading =
    metaCsvExportProfile?.kind === "campaigns_table" && metaCsvExportProfile.hasResultIndicatorColumn;

  const showAdSetOptions = !w.reportSelection && supportsAdSetSlides(w.reportType);

  const objectivesFailed = !w.reportSelection && objectivesReady && metricsStatus === "error";
  const objectivesLoading = selectedCampaigns.size > 0 && (metricsStatus === "loading" || !objectivesReady);

  const blockingCount = campaigns.filter((name) => {
    const normalized = normalizeCampaignName(name);
    return (
      selectedCampaigns.has(name) &&
      campaignRequiresConfirmation.get(normalized) === true &&
      !touchedObjectiveCampaigns.has(normalized)
    );
  }).length;

  return (
    <div className="space-y-5 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] md:pb-0">
      {w.reportType === "WEEKLY" && csvDateGuidance && csvDateGuidance.warnings.length > 0 && !csvWarningDismissed ? (
        <CsvDateGuidanceBanner
              currency={w.clientCurrency}
          guidance={csvDateGuidance}
          onContinue={() => setCsvWarningDismissed(true)}
          onRedownload={() => {
            setCsvWarningDismissed(false);
            setCsvDateGuidance(null);
            setMtdFile(null);
            setUploadSessionId(null);
            setStep(1);
          }}
        />
      ) : null}

      {metaCsvExportProfile?.kind === "campaigns_table" ? (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[14px] leading-snug text-amber-200">
          <p>{META_CAMPAIGNS_TABLE_ADSET_SKIP_HINT.headline}</p>
          <p className="mt-1 text-[13px] text-amber-200/90">{META_CAMPAIGNS_TABLE_ADSET_SKIP_HINT.recommended}</p>
        </div>
      ) : null}

      <section aria-labelledby="wizard-campaigns-section-heading" className="space-y-4 rounded-xl border border-dash-border bg-dash-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dash-border pb-4">
          <div className="flex items-start gap-3">
            <span className="nre-wizard-section-marker flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-500/25 bg-sky-500/10 text-sm font-semibold text-sky-400" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m4 6 2 2 4-4M13 6h7M4 13h16M4 19h16"/></svg></span>
            <div><h3 id="wizard-campaigns-section-heading" className="text-[16px] font-semibold text-dash-ink">Campaign selection</h3><p className="mt-1 text-[13px] text-dash-ink-secondary">Choose which campaigns to include in this report.</p></div>
          </div>
          <p className="rounded-full border border-dash-border bg-dash-bg px-2.5 py-1 text-xs text-dash-ink-secondary" role="status">{selectedCampaigns.size} of {campaigns.length} included{campaigns.length > selectedCampaigns.size ? ` · ${campaigns.length - selectedCampaigns.size} excluded` : ""}</p>
        </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-2.5">
          <input
            type="checkbox"
            checked={campaigns.length > 0 && selectedCampaigns.size === campaigns.length}
            ref={(el) => {
              if (el) el.indeterminate = selectedCampaigns.size > 0 && selectedCampaigns.size < campaigns.length;
            }}
            onChange={(e) => selectAllCampaigns(e.target.checked)}
            className="h-4 w-4 flex-shrink-0 accent-accent"
          />
          <span className="text-[14px] text-dash-ink-secondary">
            Select all campaigns
          </span>
        </label>
        {campaigns.length > 8 && (
          <input
            type="search"
            value={campaignSearch}
            onChange={(e) => setCampaignSearch(e.target.value)}
            placeholder="Search campaigns"
            aria-label="Search campaigns"
            className="w-full max-w-xs rounded-md border border-dash-border bg-dash-bg px-3 py-1.5 text-[14px] text-dash-ink outline-none focus:border-dash-accent sm:w-56"
          />
        )}
      </div>

      {campaignSpendLoading && <p role="status" className="text-[13px] text-dash-ink-secondary">Updating campaign availability…</p>}
      {!campaignSpendLoading && campaignSpendLabel?.startsWith("Spend unavailable") && <p role="alert" className="text-[13px] text-dash-ink-secondary">Campaign availability could not be checked. Return to Import and analyze again.</p>}

      <div className="space-y-3">
        {(() => {
          const query = campaignSearch.trim().toLowerCase();
          const visible = query ? campaigns.filter((name) => name.toLowerCase().includes(query)) : campaigns;
          if (visible.length === 0) {
            return (
              <p className="px-4 py-3 text-[14px] text-dash-ink-secondary">
                No campaigns match “{campaignSearch.trim()}”.
              </p>
            );
          }
          const renderCampaigns = (names: string[]) => names.map((name) => {
            const isSelected = selectedCampaigns.has(name);
            const group = adSetGroups.find((g) => g.campaignName === name);
            const isExpanded = expandedCampaigns.has(name);
            const isMultiAdSet = showAdSetOptions && !!group && group.adSetNames.length >= 2;
            const isSingleAdSet = showAdSetOptions && !!group && group.adSetNames.length === 1;
            return (
              <li key={name} className="px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <input
                    type="checkbox"
                    id={`campaign-${name}`}
                    checked={isSelected}
                    onChange={() => toggleCampaign(name)}
                    className="h-4 w-4 flex-shrink-0 accent-accent"
                  />
                  <label
                    htmlFor={`campaign-${name}`}
                    className="min-w-0 flex-1 cursor-pointer truncate text-[14px] text-dash-ink"
                    title={name}
                  >
                    {name}
                  </label>
                  {isSingleAdSet && (
                    <button
                      type="button"
                      onClick={() => toggleCampaignExpanded(name)}
                      disabled={!isSelected}
                      aria-expanded={isExpanded}
                      className={ADSET_CHIP_CLASS}
                    >
                      1 ad set {isExpanded ? "▲" : "▼"}
                    </button>
                  )}
                  {isMultiAdSet && (
                    <button
                      type="button"
                      onClick={() => toggleCampaignExpanded(name)}
                      disabled={!isSelected}
                      aria-expanded={isExpanded}
                      className={ADSET_CHIP_CLASS}
                    >
                      {group.adSetNames.length} ad sets {isExpanded ? "▲" : "▼"}
                    </button>
                  )}
                </div>

                {isSelected && group && showAdSetOptions && isExpanded && group.adSetNames.length > 0 && (
                  <AdSetSlidePicker
                    campaignName={name} adSetNames={group.adSetNames}
                    selectedAdSets={selectedAdSets} newAdSetKeys={w.newAdSetKeys}
                    onToggle={toggleAdSet} onSelectAll={selectAllAdSetsForCampaign} onClear={deselectAllAdSetsForCampaign}
                  />
                )}
              </li>
            );
          });
          const listClass = "divide-y divide-dash-border rounded-lg border border-dash-border";
          // Search includes every campaign, even when the zero-spend group is collapsed.
          if (query) return <ul className={listClass}>{renderCampaigns(visible)}</ul>;
          const zeroSpend = visible.filter(name => zeroSpendSet.has(name));
          const withSpend = visible.filter(name => !zeroSpendSet.has(name));
          const zeroSpendSelected = zeroSpend.filter(name => selectedCampaigns.has(name)).length;
          return (
            <>
              {withSpend.length > 0 ? <ul className={listClass}>{renderCampaigns(withSpend)}</ul> : null}
              {zeroSpend.length > 0 ? (
                <div className="overflow-hidden rounded-lg border border-dash-border">
                  <button
                    type="button"
                    aria-expanded={zeroSpendExpanded}
                    aria-controls={zeroSpendListId}
                    onClick={() => setZeroSpendExpanded(open => !open)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-dash-accent"
                  >
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold text-dash-ink">No spend in report dates ({zeroSpend.length.toLocaleString("en-US")})</span>
                      <span className="mt-1 block text-[13px] text-dash-ink-secondary">{zeroSpendSelected} included{!zeroSpendExpanded && " · Expand to review"}</span>
                    </span>
                    <span aria-hidden="true" className="shrink-0 text-dash-ink-secondary">{zeroSpendExpanded ? "▲" : "▼"}</span>
                  </button>
                  <div id={zeroSpendListId} hidden={!zeroSpendExpanded}>
                    {zeroSpendExpanded ? (
                      <div role="region" aria-label="Campaigns with no spend in report dates" tabIndex={0} className="max-h-96 overflow-y-auto overscroll-contain border-t border-dash-border focus-visible:outline-2 focus-visible:outline-dash-accent">
                        <ul className="divide-y divide-dash-border">{renderCampaigns(zeroSpend)}</ul>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </>
          );
        })()}
      </div>
      </section>

      {selectedCampaigns.size > 0 ? (
        <>
          {!w.reportSelection && (      <section
            aria-labelledby="wizard-objectives-section-heading"
            className="space-y-4 rounded-xl border border-dash-border bg-dash-card p-4 sm:p-5"
          >
          <div className="flex items-start gap-3 border-b border-dash-border pb-4">
            <span className="nre-wizard-section-marker flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-500/25 bg-sky-500/10 text-sm font-semibold text-sky-400" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v4m7 7h4"/></svg></span>
            <div><h3 id="wizard-objectives-section-heading" className="text-[16px] font-semibold text-dash-ink">{copy.campaignObjectives}</h3><p className="mt-1 text-[13px] text-dash-ink-secondary">{w.dataSourceMode === "api" ? "Detected from Meta API. Change a dropdown only if something looks wrong." : copy.objectivesIntro}</p></div>
          </div>

          {blockingCount > 0 ? (
            <div className="rounded-md border border-[#fc8181]/40 bg-red-950/20 px-3 py-2 text-[14px] text-[#fc8181]">
              {blockingCount === 1
                ? "1 campaign's objective could not be reliably detected — pick a value from its dropdown to continue."
                : `${blockingCount} campaigns' objectives could not be reliably detected — pick a value from each dropdown to continue.`}
            </div>
          ) : null}

          {objectivesFailed ? (
            <div role="alert" className="rounded-lg border border-dash-border p-3 text-sm text-dash-ink">
              <p>Campaign objectives and metrics could not load. Your campaign selection is saved on this screen.</p>
              <button type="button" className="mt-2 min-h-11 font-semibold text-dash-accent underline"
                onClick={() => void ensureObjectives(selectionKey)}>
                Retry loading metrics
              </button>
            </div>
          ) : objectivesLoading ? (
            <p className="text-[14px] text-dash-ink-secondary">Loading objectives…</p>
          ) : (
            <ul className="divide-y divide-dash-border overflow-hidden rounded-lg border border-dash-border">
              {campaigns
                .filter((name) => selectedCampaigns.has(name))
                .map((name) => {
                  const normalized = normalizeCampaignName(name);
                  const current = campaignObjectives.get(normalized);
                  const currentKey = current?.key ?? "results";
                  const options = OBJECTIVE_DROPDOWN_OPTIONS.some((o) => o.key === currentKey)
                    ? OBJECTIVE_DROPDOWN_OPTIONS
                    : current
                      ? [current, ...OBJECTIVE_DROPDOWN_OPTIONS]
                      : OBJECTIVE_DROPDOWN_OPTIONS;
                  const tier = campaignObjectiveConfidence.get(normalized);
                  const csvSummary = campaignCsvResultTypes.get(normalized);
                  const detectedLabel = current?.resultLabel ?? "";
                  const csvAlign =
                    csvSummary && detectedLabel
                      ? csvResultTypeMatchesDetection(csvSummary, detectedLabel)
                      : null;
                  const showCsvObjectivePanel = campaignCsvSummaryHasWizardSignal(csvSummary);
                  const badge = objectiveConfidenceBadge(tier);
                  const isBlocking =
                    campaignRequiresConfirmation.get(normalized) === true &&
                    !touchedObjectiveCampaigns.has(normalized);
                  return (
                    <li key={name}>
                      <CampaignObjectiveReview
                        key={`${normalized}-${csvAlign}-${isBlocking}`}
                        name={name} objective={detectedLabel} matched={csvAlign === true}
                        needsConfirmation={isBlocking} source={w.dataSourceMode === "api" ? "Meta API" : "CSV"}
                      >
                        <ObjectivePicker options={options} value={currentKey} label={`Objective for ${name}`} needsConfirmation={isBlocking} onChange={key => setCampaignObjective(name, key)} />
                      {showCsvObjectivePanel && csvSummary && (csvAlign === false || csvSummary.distinct.length > 1) ? (
                        <div
                          className={`mt-2 rounded-md border px-3 py-1.5 text-[13px] leading-snug ${
                            csvAlign === false
                              ? "border-[#fc8181]/50 bg-red-950/15 text-[#fecaca]"
                              : csvAlign === true
                                ? "border-emerald-500/35 bg-emerald-950/15 text-emerald-100"
                                : "border-dash-border bg-dash-bg text-dash-ink-secondary"
                          }`}
                        >
                          <p className="font-normal text-dash-ink">
                            {csvObjectiveStatusLine(
                              copy,
                              csvSummary,
                              detectedLabel,
                              csvAlign,
                              useResultIndicatorHeading,
                            )}
                          </p>
                          {csvSummary.distinct.length > 1 ? (
                            <p className="mt-1 text-[12px] text-dash-ink-secondary">{copy.csvResultTypeMultipleHint}</p>
                          ) : null}
                        </div>
                      ) : null}
                      {badge && badge.pill ? (
                        <div className="flex">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[14px] font-semibold ${badge.className}`}
                          >
                            <span aria-hidden="true">{badge.icon}</span>
                            <span>{badge.text}</span>
                          </span>
                        </div>
                      ) : null}
                      {badge && !badge.pill ? (
                        <div className={`flex items-center gap-1 text-[14px] font-medium ${badge.className}`}>
                          <span aria-hidden="true">{badge.icon}</span>
                          <span>{badge.text}</span>
                        </div>
                      ) : null}
                      </CampaignObjectiveReview>
                    </li>
                  );
                })}
            </ul>
          )}
          </section>)}
        </>
      ) : null}

      <div className="hidden gap-3 md:flex">
        <button
          onClick={() => setStep(1)}
          disabled={objectivesLoading}
          className="rounded-md border border-dash-border px-4 py-2 text-[14px] font-medium text-dash-ink hover:bg-dash-border"
        >
          {copy.back}
        </button>
        <button
          onClick={() => void handleCampaignsContinue()}
          disabled={w.setup?.missingChoices || selectedCampaigns.size === 0 || objectivesFailed || objectivesLoading || campaignSpendLoading || (!w.reportSelection && hasBlockingObjectives())}
          className="rounded-md bg-dash-accent px-4 py-2 text-[14px] font-medium text-dash-ink hover:bg-dash-accent-hover disabled:opacity-50"
        >
          {objectivesLoading ? copy.loading : (w.reportSelection ? "Continue to review" : copy.continueToMetrics)}
        </button>
      </div>

      {!w.reportSelection&&<div className="pt-6"><WizardStepHelp step={2} platform={w.platform} clientTimezone={w.clientTimezone} /></div>}

      <WizardStickyFooter
        stepLabel={copy.stepOf(2, w.reportSelection?3:4, wizardStepLabel(2, locale))}
        onBack={() => setStep(1)}
        backLabel={copy.back}
        primaryLabel={objectivesLoading ? copy.loading : (w.reportSelection ? "Continue to review" : copy.continueToMetrics)}
        onPrimary={() => void handleCampaignsContinue()}
        primaryDisabled={w.setup?.missingChoices || selectedCampaigns.size === 0 || objectivesFailed || objectivesLoading || campaignSpendLoading || (!w.reportSelection && hasBlockingObjectives())}
        primaryLoading={objectivesLoading}
      />
    </div>
  );
}
