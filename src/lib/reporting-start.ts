import { automationHref } from "./report-schedules/navigation";
import { reportPreviewHref } from "./report-workflow";

export type ReportingStartClient = {
  id: string;
  name: string;
  report: { id: string; emailsSent: number } | null;
  sentAt: string | null;
  repeatPlanned: boolean;
};

/** Generation, recorded sharing and a saved next date are separate milestones. */
export function reportingStartSteps(client: ReportingStartClient) {
  const library = `/reports?tab=library&client=${encodeURIComponent(client.id)}`;
  const shared = !!client.report && (client.report.emailsSent > 0 || !!client.sentAt);
  return [
    {
      title: "Create a report",
      detail: "Sync Meta Ads or upload a CSV. Review campaigns, objectives and metrics.",
      done: !!client.report,
      href: `/clients/${encodeURIComponent(client.id)}/reports/new`,
      action: "Create report",
    },
    {
      title: "Review & share",
      detail: "Check the report, then email it or share its browser link.",
      done: shared,
      href: client.report ? reportPreviewHref(client.id, client.report.id, library) : null,
      action: "Review report",
    },
    {
      title: "Plan the next one",
      detail: "Set a reporting deadline or prepare future drafts automatically.",
      done: client.repeatPlanned,
      href: `/reports?tab=todo&client=${encodeURIComponent(client.id)}&setup=1`,
      action: "Set next deadline",
      alternative: client.report ? automationHref(client.id, client.name) : null,
    },
  ];
}
