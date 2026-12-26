import { ReportLibraryActions } from "./report-library-actions";
import { formatReportGeneratedAt } from "@/lib/report-list-shared";
import { defaultReportDisplayName } from "@/lib/nre/report-display-name";
import type { LibraryReport } from "@/lib/report-library/model";
export function ReportLibraryRow({report,back}:{report:LibraryReport;back:string}){
 const pending=report.requiresApproval&&!report.approvedAt;
 const name=report.displayName??defaultReportDisplayName(report.reportType,report.weekStart,report.weekEnd);
 return <article className="nre-report-library-card"><div className="min-w-0"><span className="nre-report-type-label">{report.reportType==="WEBSITE"?report.platform==="SEARCH_CONSOLE"?"Search Performance":"Website Analytics":report.reportType.replaceAll("_"," ").toLowerCase()}</span><h3 className="mt-1 break-words text-base font-semibold">{!pending&&report.shareToken?<a href={`/r/${encodeURIComponent(report.shareToken)}`} target="_blank" rel="noopener noreferrer" className="nre-report-title-link">{name}</a>:name}</h3><p className="mt-2 text-xs text-dash-ink-secondary"><time dateTime={report.createdAt} title={report.client.timezone}>Generated {formatReportGeneratedAt(report.createdAt,report.client.timezone)}</time> · <span className="nre-report-status">{pending?"Awaiting approval":report.shareToken?"Link active":"Private report"}</span></p></div><ReportLibraryActions clientId={report.client.id} reportId={report.id} shareToken={pending?null:report.shareToken} pending={pending} scheduled={report.requiresApproval} hasFile={report.hasFile} back={back} slidesUrl={report.slidesUrl} editable={report.reportType!=="WEBSITE"&&report.reportType!=="COMPARISON"}/></article>;
}
