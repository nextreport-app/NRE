import type { ReactNode } from "react";

/** Marketing examples retain their dark report design in either website theme. */
export function ReportPreviewFrame({ children, label, compact = false }: {
  children: ReactNode;
  label: string;
  compact?: boolean;
}) {
  return (
    <div className={`nre-report-example ${compact ? "nre-report-example-compact" : ""}`}>
      <div className="nre-marketing-report" data-preview-theme="dark" role="region" aria-label={label}>
        {children}
      </div>
    </div>
  );
}
