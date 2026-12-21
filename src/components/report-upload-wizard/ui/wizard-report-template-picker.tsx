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
      <span className="nre-template-picker-title">Report template</span>
      <span className="nre-template-picker-selection">
        <span className="nre-template-picker-selected">{selectedLabel}</span>
        {w.reportTemplatesError && <span className="text-xs text-dash-error">Check templates</span>}
      </span>
      <span aria-hidden="true" className="nre-template-picker-toggle"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m6 9 6 6 6-6"/></svg></span>
    </summary>
    <div className="nre-template-picker-body">
    <p className="text-xs text-dash-ink-secondary">Design for PowerPoint and Google Slides.</p>
    <div className="nre-template-picker-options">
      {(["DARK", "LIGHT"] as const).map(variant => <label key={variant} className="nre-template-option" data-selected={value === `builtin:${variant}`}>
        <span aria-hidden="true" className={`nre-template-swatch ${variant === "DARK" ? "bg-[#0d1b2b]" : "bg-[#f7f3eb]"}`}/>
        <input type="radio" name={`${id}-template`} value={`builtin:${variant}`} checked={value === `builtin:${variant}`} disabled={w.generateStatus === "loading" || !w.reportTemplatesLoaded} onChange={() => w.chooseReportDesign({kind:"builtin",variant})}/>
        <span className="nre-template-option-label">{variant === "DARK" ? "Dark" : "Light"}{variant === "DARK" && <span className="nre-template-recommendation">Recommended</span>}</span>
      </label>)}
    </div>
    {w.reportTemplates.length > 0 && <label className="mt-3 block text-sm font-medium">Approved custom template<select aria-label="Approved custom template" value={design?.kind === "agency" ? design.id : ""} disabled={w.generateStatus === "loading"} onChange={e => { if(e.target.value) w.chooseReportDesign({kind:"agency",id:e.target.value}); }} className="mt-2 block w-full rounded-lg border border-dash-border bg-dash-bg p-3"><option value="" disabled>Choose an approved custom template</option>{w.reportTemplates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
    {design?.kind === "agency" && !w.reportDesignReady && w.reportTemplatesLoaded && <p role="alert" className="mt-2 text-sm text-dash-error">The previously selected template is unavailable. Choose Dark, Light, or another approved template.</p>}
    {w.reportTemplatesLoading && <p role="status" className="mt-2 text-xs text-dash-ink-secondary">Refreshing report templates…</p>}
    {w.reportTemplatesError && <p role="alert" className="mt-2 text-sm text-dash-error">{w.reportTemplatesError} <button type="button" className="font-semibold underline" onClick={() => void w.refreshReportTemplates()}>Retry</button></p>}
    <a href="/account#report-designs" target="_blank" rel="noopener noreferrer" className="nre-template-manage-link">Manage or upload templates <svg aria-hidden="true" className="ml-1" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M14 3h7v7m0-7L10 14M10 3H4v17h17v-6"/></svg></a>
    <p className="mt-1 text-xs text-dash-ink-secondary">Custom uploads need approval before use.</p>
    </div>
  </details>;
}
