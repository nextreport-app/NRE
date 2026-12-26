/** Approval gate only. Public routes must also look up an active link token. */
export function isReportPublished(report: {
  requiresApproval?: boolean;
  approvedAt?: Date | null;
}) {
  return !report.requiresApproval || !!report.approvedAt;
}
