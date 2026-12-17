"use client";
import {useWizardContext} from "../wizard-context";
import {csvReportingCalendar} from "@/lib/nre/csv-reporting-calendar";
import {DateRangePicker} from "@/components/date-range-picker";
export function ContentReportPeriodControls(){
 const w=useWizardContext();const calendar=csvReportingCalendar(w.dataSourceMode==="api"?null:w.dateBounds,new Date(),w.clientTimezone);
 return <section className="rounded-lg border border-dash-border bg-dash-bg/30 p-4"><DateRangePicker label="Reporting period" timezone={w.clientTimezone} value={{startIso:w.customStart,endIso:w.customEnd}} minIso={w.dataSourceMode==="api"?undefined:w.dateBounds?.minIso} maxIso={calendar.endIso} maxDays={366} applyLabel="Apply dates" onApply={range=>{w.editDateMode("custom");w.editCustomStart(range.startIso);w.editCustomEnd(range.endIso);}}/></section>;
}
