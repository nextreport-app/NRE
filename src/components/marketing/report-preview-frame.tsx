"use client";

import { useId, useState, type ReactNode } from "react";
import { useSiteTheme } from "@/components/site-theme-provider";

/** Preview controls affect this example only, never a user's report settings. */
export function ReportPreviewFrame({ children, label, compact = false }: {
  children: ReactNode;
  label: string;
  compact?: boolean;
}) {
  const { resolvedTheme } = useSiteTheme();
  const [choice, setChoice] = useState<"light" | "dark" | null>(null);
  const id = useId();
  const design = choice ?? resolvedTheme;
  return (
    <div className={`nre-report-example ${compact ? "nre-report-example-compact" : ""}`}>
      <div className="nre-example-toolbar">
        <span id={id} className="nre-example-label">{label}</span>
        <div className="nre-design-switch" role="group" aria-label={`${label} design`}>
          {(["light", "dark"] as const).map(mode => (
            <button key={mode} type="button" aria-pressed={design === mode} onClick={() => setChoice(mode)}>
              <span className={`nre-design-swatch nre-design-swatch-${mode}`} aria-hidden="true" />
              {mode === "light" ? "Light" : "Dark"}
            </button>
          ))}
        </div>
      </div>
      <div className="nre-marketing-report" data-preview-theme={design} role="region" aria-labelledby={id}>
        {children}
      </div>
    </div>
  );
}
