"use client";

import { useSiteTheme } from "@/components/site-theme-provider";
import { wizardStepLabel } from "@/lib/wizard-i18n";
import type { Step } from "../types";
import { getVisibleWizardSteps } from "@/lib/nre/platform-labels";

export function StepIndicator({
  step,
  visitedSteps,
  onNavigate,
  flow,
  contentReport=false,
}: {
  step: Step;
  visitedSteps: Set<Step>;
  onNavigate: (s: Step) => void;
  flow: "full" | "simple";
  contentReport?:boolean;
}) {
  const { locale } = useSiteTheme();
  const steps = getVisibleWizardSteps(flow).filter(step=>!contentReport||step!==3);
  return (
    <nav aria-label="Report progress" className={`nre-wizard-progress grid ${steps.length === 4 ? "grid-cols-4" : steps.length === 3 ? "grid-cols-3" : "grid-cols-2"} items-stretch gap-2 text-[12px] sm:text-[14px]`}>
      {steps.map((s, i) => {
        const isCompleted = s < step && visitedSteps.has(s);
        return (
          <div key={s} className="min-w-0">
            {isCompleted ? (
              <button
                type="button"
                onClick={() => onNavigate(s)}
                className="nre-wizard-progress-item nre-wizard-progress-complete flex w-full items-center justify-center gap-2 rounded-xl border border-dash-border px-2 py-2 font-medium text-dash-ink-secondary hover:text-dash-ink"
              >
                <span className="nre-wizard-step-number" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="m3 8 3 3 7-7" /></svg></span>
                <span className="min-w-0 break-words">{wizardStepLabel(s, locale)}</span>
              </button>
            ) : (
              <span
                aria-current={s === step ? "step" : undefined}
                className={
                  s === step
                    ? "nre-wizard-progress-item nre-wizard-step-current flex items-center justify-center gap-2 rounded-xl border px-2 py-2 text-center font-semibold"
                    : "nre-wizard-progress-item flex items-center justify-center gap-2 rounded-xl border border-dash-border px-2 py-2 text-center text-dash-ink-secondary"
                }
              >
                <span className="nre-wizard-step-number" aria-hidden="true">{i + 1}</span>
                <span className="min-w-0 break-words">{wizardStepLabel(s, locale)}</span>
              </span>
            )}
          </div>
        );
      })}
    </nav>
  );
}

/** Small inline spinner for the Preview screen's "Generating your report…" state — no extra dependency needed for one spinning icon. */
