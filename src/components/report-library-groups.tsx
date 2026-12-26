import Link from "./intent-link";
import {ReportLibraryRow} from "./report-library-row";
import {ReportClientHistory} from "./report-client-history";
import {libraryReportDto,type StoredLibraryReport,type LibraryFilters} from "@/lib/report-library/model";
export function ReportLibraryGroups({reports,back,counts={},filters={}}:{reports:StoredLibraryReport[];back:string;counts?:Record<string,number>;filters?:LibraryFilters}){
 const groups=new Map<string,StoredLibraryReport[]>();
 for(const report of reports){const rows=groups.get(report.client.id)??[];rows.push(report);groups.set(report.client.id,rows)}
 return <div className="nre-report-groups">{[...groups.entries()].map(([id,rows])=>{
  rows.sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime()||b.id.localeCompare(a.id));
  const latest=libraryReportDto(rows[0]),total=counts[id]??rows.length;
  return <section key={id} className="nre-report-client-group" aria-labelledby={`reports-${id}`}>
   <header className="nre-report-group-heading">
    <div><h2 id={`reports-${id}`}>{latest.client.accountName}</h2><p>{total} report{total===1?"":"s"} · latest first</p></div>
    <Link className="nre-report-action-secondary" href={`/clients/${encodeURIComponent(id)}/reports/monthly/new`} aria-label={`Create unified monthly report for ${latest.client.accountName}`}>Unified monthly report</Link>
   </header>
   <div className="nre-report-group-rows"><ReportLibraryRow report={latest} back={back}/><ReportClientHistory key={`${id}:${latest.id}:${JSON.stringify(filters)}`} clientId={id} latest={{id:latest.id,createdAt:latest.createdAt}} count={Math.max(0,total-1)} filters={filters} back={back}/></div>
  </section>;
 })}</div>;
}
