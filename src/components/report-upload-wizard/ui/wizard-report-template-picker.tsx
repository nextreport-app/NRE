"use client";
import { useId } from "react";
import { useWizardContext } from "../wizard-context";
export function WizardReportTemplatePicker() {
  const w = useWizardContext();
  const id = useId();
  if (w.platform !== "META") return null;
  const design = w.reportDesign;
  const value = design?.kind === "agency" ? design.id : design?.kind === "builtin" ? `builtin:${design.variant}` : "";
  const selectedLabel = design?.kind === "agency" ? w.reportTemplates.find(t => t.id === design.id)?.name ?? "Custom template" : design?.kind === "builtin" ? design.variant === "DARK" ? "Dark" : "Light" : "Loading…";
  return <details aria-labelledby={`${id}-title`} className="nre-template-picker rounded-xl border border-dash-border bg-dash-card">
    <summary id={`${id}-title`} className="nre-template-picker-summary">
      <span aria-hidden="true" className={`nre-template-miniature ${design?.kind === "builtin" && design.variant === "LIGHT" ? "nre-template-miniature-light" : design?.kind === "agency" ? "nre-template-miniature-custom" : ""}`}>
        <span className="nre-template-miniature-heading"/><span className="nre-template-miniature-line"/>
        <span className="nre-template-miniature-chart"><i/><i/><i/><i/></span>
      </span>
      <span className="nre-template-picker-heading">
        <span className="nre-template-picker-title">Report template</span>
        <span className="nre-template-picker-caption">PowerPoint &amp; Google Slides design</span>
      </span>
      <span className="nre-template-picker-selection">
        <span className="nre-template-picker-selected">{selectedLabel}</span>
        {design?.kind === "builtin" && design.variant === "DARK" && <span className="nre-template-picker-badge">Recommended</span>}
        {w.reportTemplatesError && <span className="text-xs text-dash-error">Check templates</span>}
      </span>
      <span aria-hidden="true" className="nre-template-picker-toggle"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m6 9 6 6 6-6"/></svg></span>
    </summary>
    <div className="nre-template-picker-body">
    <p className="mt-1 text-sm text-dash-ink-secondary">{w.automationCadence ? "Choose the PowerPoint and Google Slides design for this automation’s reports." : "Choose the PowerPoint and Google Slides design for this report."}</p>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      {(["DARK", "LIGHT"] as const).map(variant => <label key={variant} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${value === `builtin:${variant}` ? "border-dash-accent bg-dash-accent/10" : "border-dash-border"}`}>
        <span aria-hidden="true" className={`h-9 w-10 shrink-0 rounded-md border border-dash-border ${variant === "DARK" ? "bg-[#0d1b2b]" : "bg-[#f7f3eb]"}`}/>
        <input type="radio" name={`${id}-template`} value={`builtin:${variant}`} checked={value === `builtin:${variant}`} disabled={w.generateStatus === "loading" || !w.reportTemplatesLoaded} onChange={() => w.chooseReportDesign({kind:"builtin",variant})}/>
        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">{variant === "DARK" ? "Dark" : "Light"}{variant === "DARK" && <span className="rounded-full bg-dash-accent/10 px-2 py-1 text-xs font-medium text-dash-accent">Recommended</span>}</span>
      </label>)}
    </div>
    {w.reportTemplates.length > 0 && <label className="mt-3 block text-sm font-medium">Approved custom template<select aria-label="Approved custom template" value={design?.kind === "agency" ? design.id : ""} disabled={w.generateStatus === "loading"} onChange={e => { if(e.target.value) w.chooseReportDesign({kind:"agency",id:e.target.value}); }} className="mt-2 block w-full rounded-lg border border-dash-border bg-dash-bg p-3"><option value="" disabled>Choose an approved custom template</option>{w.reportTemplates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
    {design?.kind === "agency" && !w.reportDesignReady && w.reportTemplatesLoaded && <p role="alert" className="mt-2 text-sm text-dash-error">The previously selected template is unavailable. Choose Dark, Light, or another approved template.</p>}
    {w.reportTemplatesLoading && <p role="status" className="mt-2 text-xs text-dash-ink-secondary">Refreshing report templates…</p>}
    {w.reportTemplatesError && <p role="alert" className="mt-2 text-sm text-dash-error">{w.reportTemplatesError} <button type="button" className="font-semibold underline" onClick={() => void w.refreshReportTemplates()}>Retry</button></p>}
    <a href="/account#report-designs" target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-10 items-center text-sm font-semibold text-dash-accent hover:underline">Manage or upload templates <svg aria-hidden="true" className="ml-1.5" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M14 3h7v7m0-7L10 14M10 3H4v17h17v-6"/></svg></a>
    <p className="text-xs text-dash-ink-secondary">Custom uploads need conversion and approval before use.</p>
    </div>
  </details>;
}
