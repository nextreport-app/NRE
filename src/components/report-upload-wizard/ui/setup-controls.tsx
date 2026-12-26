"use client";

import { useWizardContext } from "../wizard-context";
import { metaReportTitle } from "@/lib/nre/meta-report-content/selection";

const action = "inline-flex min-h-11 items-center justify-center rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm font-semibold text-dash-accent hover:underline disabled:opacity-50";

export function SetupControls() {
  const w = useWizardContext();
  const s = w.setup;
  if (!s?.enabled || w.platform !== "META") return null;
  const busy = w.apiSyncStatus === "loading" || w.analyzeStatus === "loading" || w.generateStatus === "loading";
  const setup = s.active ?? (w.step === 1 ? s.candidate : null);
  if (!setup && !s.message && w.step === 1) return null;
  return <aside aria-label="Report setup" className="my-4 space-y-3 rounded-xl border border-dash-border bg-dash-card p-4 text-sm text-dash-ink">
    {setup && w.step === 1 && <>
      <div>
        <h2 className="font-semibold">{s.active ? "Review your setup before importing" : setup.dashboard ? "From Meta Ads Metrics" : "Resume a saved setup"}</h2>
        <p className="mt-1 break-words">{setup.layout ? metaReportTitle(setup.layout) : setup.reportType.replaceAll("_"," ").toLowerCase()} · {setup.period.startIso} – {setup.period.endIso} · {setup.timezone} · {setup.campaigns.length} {setup.campaigns.length === 1 ? "campaign" : "campaigns"}</p>
        <p className="text-dash-ink-secondary">{setup.account ? "Meta Ads · account ending " + setup.account.slice(-4) : "CSV"} · {new Date(setup.savedAt).toLocaleString()}</p>
      </div>
      <details>
        <summary className="cursor-pointer font-medium text-dash-accent">Check campaign choices</summary>
        <ul className="mt-2 max-h-48 list-disc overflow-auto pl-5">{setup.campaigns.map((row,i) =>
          <li key={i} className="break-words">{row.name}{row.objective ? " · " + row.objective : ""}{row.id ? " · " + row.id : ""}</li>)}</ul>
      </details>
      <p className="text-dash-ink-secondary">{setup.source === "csv" ? "Attach the original export again. No file was saved." : "Sync Meta Ads to verify these choices with fresh data. Nothing is generated automatically."}
        {setup.dashboard && <> The current period and compatible metrics carry over. Comparison dates and dashboard breakdowns stay in Meta Ads Metrics.
          {setup.dashboard.hasDrilldowns && <strong> This report uses campaign totals. Selected ads and ad sets are excluded as filters.</strong>}</>}
      </p>
      <div className="flex flex-wrap gap-2">
        {!s.active && <button type="button" disabled={busy || !!w.uploadSessionId} onClick={s.resume} className={action}>
          {setup.dashboard ? "Use this view" : "Resume setup"}</button>}
        <button type="button" disabled={busy} className={action} onClick={s.active ? s.startFresh : s.discard}>
          {s.active ? "Start fresh" : setup.dashboard ? "Dismiss view" : "Discard saved setup"}</button>
      </div>
    </>}
    {w.step > 1 && <>
      {s.notice && <p role="status" className="break-words">{s.notice}</p>}
      {s.missingChoices && <button type="button" className={action} disabled={!w.selectedCampaigns.size} onClick={s.confirm}>I checked the campaign selection</button>}
      {s.metricNotice && <p role="status" className="break-words">{s.metricNotice}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={action} disabled={busy || s.missingChoices || !w.selectedCampaigns.size} onClick={s.save}>Save setup</button>
        <span className="min-w-0 flex-1 basis-52 text-dash-ink-secondary">Keep choices on this device for 7 days. Only the latest setup for this client is kept.</span>
      </div>
    </>}
    {s.message && <p role="status">{s.message}</p>}
  </aside>;
}
