"use client";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import { useEffect,useRef,useState } from "react";
import { TIMEZONE_GROUPS } from "@/lib/validators/client";
import type { CompassScheduleSettings } from "@/lib/compass/schedule-model";
type View={settings:CompassScheduleSettings;recipient:string;nextDueAt:string|null;lastOutcome:string|null;delivery:{status:string;acceptedAt:string|null;createdAt:string}|null};
export function CompassDailyDelivery({clientId}:{clientId:string}){
  const panel=useRef<HTMLDetailsElement>(null);
  const [view,setView]=useState<View|null>(null),[settings,setSettings]=useState<CompassScheduleSettings|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [loadVersion,setLoadVersion]=useState(0);
  useEffect(()=>{
    if(window.location.hash==="#daily-delivery"&&panel.current)panel.current.open=true;
    const controller=new AbortController();
    void fetchWithTimeout(`/api/compass/schedule?clientId=${encodeURIComponent(clientId)}`,{cache:"no-store",signal:controller.signal}).then(async res=>{const data=await res.json();if(!res.ok)throw Error(data.error??"Could not read daily delivery settings.");if(!controller.signal.aborted){setView(data);setSettings(data.settings);}}).catch(e=>{if(!controller.signal.aborted)setError(requestErrorMessage(e, "Could not load delivery settings."));});
    return ()=>controller.abort();
  },[clientId,loadVersion]);
  async function save(next:CompassScheduleSettings){
    setBusy(true);setError("");setNotice("");
    try{
      const res=await fetchWithTimeout("/api/compass/schedule",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId,settings:next})});const data=await res.json();if(!res.ok)throw Error(data.error??"Could not save daily delivery.");setView(data);setSettings(data.settings);setNotice(next.enabled?"Daily briefing enabled. Your next delivery is shown below.":"Daily briefing paused. No new briefing emails will be sent.");
    }catch(e){setError(requestErrorMessage(e, "Could not save delivery."));}finally{setBusy(false);}
  }
  const status=view?.delivery?.status;
  return <section id="daily-delivery" className="nre-compass-daily"><details ref={panel}><summary className="nre-compass-daily-heading"><span className="nre-compass-daily-title">Daily email briefing <span aria-hidden="true">⌄</span></span><span className={`nre-compass-status ${view?.settings.enabled?"nre-compass-status-ready":"nre-compass-status-missing"}`}>{view?.settings.enabled?"Enabled":"Off"}</span></summary><p>A short Compass briefing for this client, delivered to your account email. Nothing is sent to your clients.</p>{error&&<p role="alert" className="nre-compass-error">{error}</p>}{error&&!settings&&<button type="button" className="nre-report-action-secondary" onClick={()=>{setError("");setLoadVersion(value=>value+1);}}>Retry settings</button>}{settings&&view?<form onSubmit={e=>{e.preventDefault();void save({...settings,enabled:true});}}>
    <p className="nre-compass-daily-recipient">To: <strong>{view.recipient}</strong></p>
    <div className="nre-compass-daily-fields"><label>Send at<input type="time" required value={settings.time} disabled={busy} onChange={e=>setSettings({...settings,time:e.target.value})}/></label><label>Timezone<select value={settings.timezone} disabled={busy} onChange={e=>setSettings({...settings,timezone:e.target.value})}>{!TIMEZONE_GROUPS.some(g=>g.zones.some(z=>z.value===settings.timezone))&&<option value={settings.timezone}>{settings.timezone}</option>}{TIMEZONE_GROUPS.map(g=><optgroup label={`${g.flag} ${g.region}`} key={g.region}>{g.zones.map(z=><option key={z.value} value={z.value}>{z.label}</option>)}</optgroup>)}</select></label><label>Briefing period<select value={settings.days} disabled={busy} onChange={e=>setSettings({...settings,days:Number(e.target.value) as 7|30})}><option value={7}>Last 7 completed days</option><option value={30}>Last 30 completed days</option></select></label></div>
    <p>Connected sources are refreshed when needed. Meta uses the matching period already configured in its dashboard. Unavailable or delayed data is labelled, with no invented conclusions.</p><div className="nre-compass-daily-actions"><button className="nre-report-action-primary" disabled={busy} type="submit">{busy?"Saving…":view.settings.enabled?"Save schedule":"Enable daily briefing"}</button>{view.settings.enabled&&<button className="nre-report-action-secondary" disabled={busy} type="button" onClick={()=>void save({...view.settings,enabled:false})}>Pause delivery</button>}</div>
    {notice&&<p role="status">{notice}</p>}{view.nextDueAt&&<p><strong>Next scheduled:</strong> {new Date(view.nextDueAt).toLocaleString(undefined,{timeZone:view.settings.timezone,dateStyle:"medium",timeStyle:"short"})} · {view.settings.timezone}</p>}<p className="nre-compass-daily-footnote">Delivery follows the background runner, usually within a few minutes of your chosen time. The latest due briefing is prepared after downtime; missed days are not sent in a batch.</p>
    {status&&<p>Latest email ({new Date(view.delivery!.createdAt).toLocaleDateString(undefined,{timeZone:view.settings.timezone})}): {status==="ACCEPTED"?"Accepted by email provider":status==="CANCELLED"?"Cancelled after settings or evidence changed":status==="REVIEW"?"Provider-log review required":"Queued; acknowledgement pending"}. {status==="ACCEPTED"?"Inbox delivery is not confirmed.":""}</p>}{view.lastOutcome&&!status&&<p>{view.lastOutcome}</p>}
    </form>:!error&&<p role="status">Loading delivery settings…</p>}</details></section>;
}
