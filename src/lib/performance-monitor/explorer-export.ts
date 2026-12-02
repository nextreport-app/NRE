import type {PerformanceFacts} from './facts';
import {accountHighlightMetrics,remainingAccountMetrics,campaignComparisonMetrics} from './dashboard-metrics';
import {includeMetric,type DashboardFilters} from './explorer';
export function dashboardExportRows(facts:PerformanceFacts,filters:DashboardFilters,meta:{client:string;currency:string;timezone:string;checkedAt:string;scope:string;scopeCheckedAt?:string}){
 const base={snapshot_type:'Performance data snapshot',client:meta.client,scope:meta.scope,currency:meta.currency,timezone:meta.timezone,source_checked_at:meta.checkedAt,scope_checked_at:meta.scopeCheckedAt??'',selected_start:facts.periodA.startIso,selected_end:facts.periodA.endIso,previous_start:facts.periodB.startIso,previous_end:facts.periodB.endIso};
 const rows=(metrics:ReturnType<typeof campaignComparisonMetrics>,level:string,name:string,objective:string,id='')=>metrics.filter(m=>includeMetric(m,filters.metricKeys)).map(m=>({...base,level,name,campaign_id:id,objective,metric:m.label,unit:m.unit??'number',selected:m.current??null,previous:m.previous??null,absolute_change:m.current!=null&&m.previous!=null?m.current-m.previous:null,percent_change:m.current!=null&&m.previous!=null&&m.previous!==0?(m.current/m.previous-1)*100:null,like_for_like:m.comparable!==false}));
 return [...rows([...accountHighlightMetrics(facts),...remainingAccountMetrics(facts)],'account',meta.scope,'Grouped by objective'),...facts.campaigns.filter(c=>c.current.spend>0).flatMap(c=>rows(campaignComparisonMetrics(c),'campaign',c.name,c.objective,c.id??''))];
}
export function safeSpreadsheetText(value:unknown):string|number|boolean|null{
 if(value==null)return null;if(typeof value==='number'||typeof value==='boolean')return value;
 const text=String(value);return /^[\s\u0000-\u001f]*[=+\-@]/.test(text)?`'${text}`:text;
}
export function dashboardCsv(rows:ReturnType<typeof dashboardExportRows>){
 if(!rows.length)throw Error('Select at least one available metric to export.');
 const keys=Object.keys(rows[0]);const cell=(value:unknown)=>`"${String(safeSpreadsheetText(value)??'').replace(/"/g,'""')}"`;
 return '\uFEFF'+[keys.map(cell).join(','),...rows.map(row=>keys.map(k=>cell(row[k as keyof typeof row])).join(','))].join('\r\n');
}
export async function downloadDashboard(rows:ReturnType<typeof dashboardExportRows>,format:'csv'|'xlsx',filename:string){
 if(!rows.length)throw Error('Select at least one available metric to export.');
 let blob:Blob;
 if(format==='csv')blob=new Blob([dashboardCsv(rows)],{type:'text/csv;charset=utf-8'});
 else {const XLSX=await import('xlsx');const sheet=XLSX.utils.json_to_sheet(rows.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,safeSpreadsheetText(value)]))));const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,sheet,'Performance data');blob=new Blob([XLSX.write(book,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});}
 const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`${filename}.${format}`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
