"use client";

import { useSiteTheme } from "@/components/site-theme-provider";
import { wizardStepLabel } from "@/lib/wizard-i18n";
import type { Step } from "../types";
import { getVisibleWizardSteps } from "@/lib/nre/platform-labels";

export function StepIndicator({
  step,
  visitedSteps,
  onNavigate,
  canNavigate,
  flow,
  contentReport=false,
}: {
  step: Step;
  visitedSteps: Set<Step>;
  onNavigate: (s: Step) => void;
  canNavigate?: (s: Step) => boolean;
  flow: "full" | "simple";
  contentReport?:boolean;
}) {
  const { locale } = useSiteTheme();
  const steps = getVisibleWizardSteps(flow).filter(step=>!contentReport||step!==3);
  return (
    <nav aria-label="Report progress" className={`nre-wizard-progress grid ${steps.length === 4 ? "grid-cols-4" : steps.length === 3 ? "grid-cols-3" : "grid-cols-2"} items-center gap-2 text-[12px] sm:flex sm:flex-wrap sm:gap-y-3 sm:text-[14px]`}>
      {steps.map((s, i) => {
        const isCompleted = s < step && visitedSteps.has(s);
        return (
          <div key={s} className="min-w-0 sm:flex sm:items-center sm:gap-2">
            <button
              type="button"
              onClick={() => onNavigate(s)}
              disabled={(s !== step && !visitedSteps.has(s)) || (canNavigate ? !canNavigate(s) : false)}
              aria-current={s === step ? "step" : undefined}
              title={s !== step && !visitedSteps.has(s) ? "Use the Continue button at the bottom to reach this step." : canNavigate && !canNavigate(s) ? "Complete the required data in earlier screens first." : undefined}
              className={`flex w-full items-center justify-center gap-1.5 rounded-full px-2 py-1.5 text-center sm:w-auto sm:px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-accent enabled:cursor-pointer disabled:cursor-not-allowed ${s === step ? "nre-wizard-step-current border font-semibold" : isCompleted ? "font-medium text-dash-ink-secondary hover:text-dash-ink" : "border border-dash-border text-dash-ink-secondary enabled:hover:border-dash-accent enabled:hover:text-dash-accent"}`}
            >
              {isCompleted && <span className="hidden h-1.5 w-1.5 shrink-0 rounded-full bg-dash-success sm:block" aria-hidden="true" />}
              <span className="min-w-0 break-words">{wizardStepLabel(s, locale)}</span>
            </button>
            {i < steps.length - 1 && <span aria-hidden="true" className="hidden text-dash-ink-secondary sm:inline">→</span>}
          </div>
        );
      })}
    </nav>
  );
}

/** Small inline spinner for the Preview screen's "Generating your report…" state — no extra dependency needed for one spinning icon. */
