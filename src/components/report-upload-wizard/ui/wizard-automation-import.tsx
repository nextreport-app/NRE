"use client";
import { WizardReportSetupPanel } from "./wizard-report-setup-panel";
import { WeeklyPeriodControls } from "./weekly-period-controls";
import { ReportPeriodControls } from "./report-period-controls";
import { WizardDataSourcePanel } from "@/components/wizard-data-source-panel";
import { useWizardContext } from "../wizard-context";
export function WizardAutomationImport() {
  const w = useWizardContext();
  if (!w.automationCadence) return null;
  const analysisError =
    w.analyzeStatus === "error"
      ? w.analyzeMessage || "Could not analyze the synced data. Please retry."
      : w.analyzeStatus === "invalid"
        ? w.analyzeErrors.map((error) => error.message).join(" ") ||
          "Please check the synced data."
        : null;
  return (
    <div className="space-y-4 rounded-xl border border-dash-border bg-dash-card p-5">
      <p className="text-sm text-dash-ink-secondary">
        Connect your Meta Ads account once. Future reports fetch fresh data
        automatically using the choices you save in this wizard.
        {w.reportType === "MONTHLY" && " These dates are for setup. Choose the recurring reporting period in the final step."}
      </p>
      <WizardReportSetupPanel
        source="api"
        reportType={w.reportType}
        reportTypeLabel={w.reportTypeLabel()}
        platform="META"
        clientTimezone={w.clientTimezone}
        onReportTypeChange={w.handleReportTypeChange}
      />
      {w.reportType === "WEEKLY" ? (
        <WeeklyPeriodControls />
      ) : (
        <ReportPeriodControls stage="import" />
      )}
      <WizardDataSourcePanel
        clientId={w.clientId}
        clientName={w.clientName}
        linkedMetaAdAccountId={w.linkedMetaAdAccountId}
        linkedMetaAdAccountName={w.linkedMetaAdAccountName}
        clientTimezone={w.clientTimezone}
        onTimezoneUpdated={w.updateApiTimezone}
        platform="META"
        reportSelection={{
          reportType: w.reportType,
          dateSelection: w.schedulingDateSelection(),
          comparisonPeriodA: w.comparisonPeriodA ?? undefined,
          comparisonPeriodB: w.comparisonPeriodB ?? undefined,
        }}
        metaConnected={w.metaConnected}
        metaConnectedName={w.metaConnectedName}
        metaConfigured={w.metaConfigured}
        googleAdsConnected={false}
        googleAdsConfigured={false}
        tiktokConnected={false}
        tiktokConfigured={false}
        onSynced={w.handleApiSynced}
        onSyncStart={w.handleApiSyncStart}
        syncStatus={w.analyzeStatus === "loading" ? "loading" : w.apiSyncStatus}
        syncError={w.apiSyncError || analysisError}
        onSyncError={(message) => {
          w.setApiSyncStatus("error");
          w.setApiSyncError(message);
        }}
        onMetaAccountChanged={w.handleApiAccountChange}
        onMetaProfileSelected={w.handleApiProfileSelection}
        onMetaAccountSelectionChange={w.setSelectedApiAdAccountId}
      />
    </div>
  );
}
