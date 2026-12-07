import type { ReactNode, Ref } from "react";

/** Presentation only: navigation, validation and report state stay with the wizard. */
export function WizardStudioFrame({
  step,
  ready,
  headerRef,
  clientBar,
  heading,
  progress,
  reportLabel,
  clientName,
  sourceLabel,
  dateLabel,
  stepSummary,
  workspaceLabel,
  children,
}: {
  step: number;
  ready: boolean;
  headerRef?: Ref<HTMLDivElement>;
  clientBar: ReactNode;
  heading: ReactNode;
  progress: ReactNode;
  reportLabel: string;
  clientName: string;
  sourceLabel: string;
  dateLabel?: string;
  stepSummary: string;
  workspaceLabel?: string;
  children: ReactNode;
}) {
  return (
    <div
      className="nre-report-wizard nre-blue-studio"
      data-wizard-step={step}
      data-report-ready={ready ? "true" : "false"}
    >
      <div className="nre-studio-context" ref={headerRef}>
        {clientBar}
      </div>
      <div className="nre-studio-layout">
        <aside className="nre-studio-rail">
          <div className="nre-studio-rail-heading">
            {workspaceLabel && (
              <p className="nre-studio-eyebrow">{workspaceLabel}</p>
            )}
            <p className="nre-studio-report-label">{reportLabel}</p>
          </div>
          {progress}
          <div className="nre-studio-rail-context">
            <p className="nre-studio-rail-client">{clientName}</p>
            {dateLabel && <p>{dateLabel}</p>}
            <p>{sourceLabel}</p>
          </div>
        </aside>
        <div className="nre-studio-panel">
          {!ready && (
            <div className="nre-studio-panel-heading">
              <p className="nre-studio-step-summary">{stepSummary}</p>
              {heading}
            </div>
          )}
          <div className="nre-studio-content space-y-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
