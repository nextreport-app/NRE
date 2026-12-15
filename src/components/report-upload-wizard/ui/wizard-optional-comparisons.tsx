"use client";

import { PreviousMonthDataWizardPanel } from "@/components/previous-month-data-wizard-panel";
import { useWizardContext } from "../wizard-context";

export function WizardOptionalComparisons({ embedded = false }: { embedded?: boolean }) {
  const w = useWizardContext();
  if (w.reportType !== "WEEKLY") return null;

  const panel = (
    <PreviousMonthDataWizardPanel
      sourceMode={w.dataSourceMode}
      onResync={() => w.setStep(1)}
      clientId={w.clientId}
      uploadSessionId={w.uploadSessionId}
      onAvailabilityChange={ready => {
        // Mount/focus checks commonly repeat the current availability. Marking
        // an unchanged value as refreshing leaves no dependency change to
        // trigger a replacement preview, blocking Generate indefinitely.
        if (ready === w.previousMonthHasFile) return;
        w.onPreviousMonthSettingsChanged();
        w.setPreviousMonthHasFile(ready);
      }}
      clientTimezone={w.clientTimezone}
      currencySymbol={w.currencySymbol}
      initialHasFile={w.previousMonthHasFile}
      initialUpdatedAt={w.previousMonthUpdatedAt}
      initialCampaigns={w.previousMonthCampaigns}
      initialSelectedCampaigns={w.previousMonthSelectedCampaigns}
      initialCampaignSpend={w.previousMonthCampaignSpend}
      includeInReport={w.includePreviousMonthComparison}
      onIncludeInReportChange={include => {
        if (include === w.includePreviousMonthComparison) return;
        w.onPreviousMonthSettingsChanged();
        w.setIncludePreviousMonthComparison(include);
      }}
      onUploadingChange={w.setPreviousMonthUploading}
      onUploaded={meta => {
        w.onPreviousMonthSettingsChanged();
        w.setPreviousMonthHasFile(true);
        w.setPreviousMonthUpdatedAt(new Date().toISOString());
        if (meta) {
          w.setPreviousMonthCampaigns(meta.campaigns);
          w.setPreviousMonthSelectedCampaigns(meta.selectedCampaigns);
          if (meta.campaignSpend) w.setPreviousMonthCampaignSpend(meta.campaignSpend);
        }
      }}
      onCampaignsChange={meta => {
        const selectionChanged = JSON.stringify(meta.selectedCampaigns) !== JSON.stringify(w.previousMonthSelectedCampaigns);
        if (selectionChanged) {
          w.onPreviousMonthSettingsChanged();
          w.setPreviousMonthSelectedCampaigns(meta.selectedCampaigns);
        }
        if (meta.campaigns.join("\0") !== w.previousMonthCampaigns.join("\0")) {
          w.setPreviousMonthCampaigns(meta.campaigns);
        }
      }}
    />
  );
  if (embedded) return panel;
  return <details className="rounded-lg border border-dash-border bg-dash-card p-4">
    <summary className="cursor-pointer text-sm font-semibold text-dash-ink">Optional comparisons{w.includePreviousMonthComparison ? " · Previous-month totals enabled" : ""}</summary>
    <div className="mt-4">{panel}</div>
  </details>;
}
