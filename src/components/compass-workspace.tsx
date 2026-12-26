"use client";
import Link from "next/link";
import { SaveReportEvidence } from "./save-report-evidence";
import { CompassDailyDelivery } from "./compass-daily-delivery";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import { useEffect, useRef, useState } from "react";
import type { CompassAnswer, CompassTopic } from "@/lib/compass/model";
const prompts = ["How is our business doing?", "What needs attention?", "What is working well?", "Where should I focus next?", "Show recorded sales outcomes", "Did our last change help?"];
const stamp = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
type WorkspaceProps = { clients: {id:string;accountName:string}[]; initialClientId:string };
export function CompassWorkspace({clients,initialClientId}:WorkspaceProps) {
  const [clientId,setClientId]=useState(initialClientId),[days,setDays]=useState<7|30>(7);
  return <CompassSession key={`${clientId}:${days}`} clients={clients} clientId={clientId} days={days} onClientChange={setClientId} onDaysChange={setDays}/>;
}
function CompassSession({clients,clientId,days,onClientChange,onDaysChange}:{clients:WorkspaceProps["clients"];clientId:string;days:7|30;onClientChange:(id:string)=>void;onDaysChange:(days:7|30)=>void}) {
  const [question,setQuestion]=useState(""),[messages,setMessages]=useState<{question:string;answer:CompassAnswer}[]>([]),[busy,setBusy]=useState(!!clientId),[error,setError]=useState(""),[copied,setCopied]=useState(false);
  const version=useRef(0),controller=useRef<AbortController|null>(null),latestTopic=useRef<CompassTopic|undefined>(undefined);
  const current=messages.at(-1)?.answer;
  const latestReply = useRef<HTMLDivElement>(null);
  const revealReply = useRef(false);
  useEffect(() => {
    if (!revealReply.current) return;
    revealReply.current = false;
    latestReply.current?.focus({ preventScroll: true });
    latestReply.current?.scrollIntoView({ block: "start" });
  }, [messages]);
  async function ask(text:string,brief=false) {
    if(!clientId || !text.trim())return;
    const request=++version.current;
    controller.current?.abort();controller.current=new AbortController();
    setBusy(true);setError("");setCopied(false);
    try {
      const response=await fetchWithTimeout("/api/compass",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",signal:controller.current.signal,body:JSON.stringify({clientId,days,question:text.trim(),brief,previousTopic:latestTopic.current})});
      const data=await response.json();
      if(request!==version.current)return;
      if(!response.ok)throw Error(data.error??"Compass could not read this client's evidence. Try again.");
      latestTopic.current=data.topic;
      // Keep the initial load in place and avoid moving someone who is typing.
      revealReply.current = !brief && !document.querySelector("#compass-question:focus");
      if (!brief) setQuestion(value => value.trim() === text.trim() ? "" : value);
      setMessages(old=>[...(brief?[]:old),{question:brief?"Your performance briefing":text.trim(),answer:data}].slice(-6));
    }catch(e){if(request===version.current && !(e instanceof Error && e.name==="AbortError"))setError(requestErrorMessage(e,"Could not load Compass."));}
    finally{if(request===version.current)setBusy(false);}
  }
  function cancelRequest(){controller.current?.abort();++version.current;setBusy(false);setError("Request stopped. You can try again.");}
  useEffect(()=>{
    const timer = window.setTimeout(()=>void ask("Give me a performance briefing",true),0);
    return ()=>{window.clearTimeout(timer);controller.current?.abort();};
    // The parent keys this session by client/range, isolating state and requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  async function copyBrief() {
    if(!current)return;
    const text=[`NextReport Compass · ${current.context.client.name}`,`Read at ${current.context.checkedAt}`,current.text,...current.findings.map(f=>`${f.title}\n${f.sourceId==="crm"?"Recorded outcomes":"What changed"}: ${f.evidence}${f.meaning?`\nWhy it matters: ${f.meaning}`:""}`),"Next actions",...current.nextSteps,"Source evidence",...current.context.sources.map(s=>`${s.name}: ${s.status}; ${s.current?`${s.current.startIso} to ${s.current.endIso}`:"no period available"}; ${s.timezone}; checked ${s.checkedAt??"not available"}\n${new URL(s.href,window.location.origin)}`),"Limitations",...current.limitations].join("\n\n");
    try{await navigator.clipboard.writeText(text);setCopied(true);}catch{setError("Clipboard access was blocked. You can select and copy the briefing text.");}
  }
  return <div className="nre-compass">
    <header className="nre-compass-heading"><span className="nre-compass-mark" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="16" cy="16" r="12"/><path d="m21 11-3 7-7 3 3-7 7-3Z"/><path d="m14 14 4 4"/></svg></span><div><div className="flex items-center gap-2"><h1>NextReport Compass</h1><span className="nre-compass-beta">Beta</span></div><p>Compare saved performance data, see what changed and decide what to check next.</p></div></header>
    {!clients.length?<section className="nre-compass-empty"><h2>Start with a client workspace</h2><p>Add a client, connect a source and load its performance dashboard. Compass will use its saved evidence here.</p><Link className="nre-report-action-primary" href="/clients/new">Add a client</Link></section>:<>
      <section className="nre-compass-controls" aria-label="Compass client and period"><label>Client<select value={clientId} onChange={e=>onClientChange(e.target.value)}>{clients.map(c=><option key={c.id} value={c.id}>{c.accountName}</option>)}</select></label><label>Marketing comparison period<select value={days} onChange={e=>onDaysChange(Number(e.target.value) as 7|30)}><option value={7}>Last 7 completed days</option><option value={30}>Last 30 completed days</option></select></label><button type="button" className="nre-report-action-secondary" disabled={busy} onClick={()=>void ask("Give me a performance briefing",true)}>Reload saved evidence</button></section>
      <CompassDailyDelivery key={clientId} clientId={clientId}/>
      <div className="nre-compass-layout"><section className="nre-compass-conversation" aria-label="Ask Compass">
        <div className="nre-compass-intro"><h2>Your performance, in plain language</h2><p>Ask about recorded changes, stronger activity or where to investigate. Compass does not change ads or spend.</p><div className="nre-compass-prompts">{prompts.map(prompt=><button type="button" key={prompt} disabled={busy} onClick={()=>void ask(prompt)}>{prompt}</button>)}</div></div>
        {messages.map((message,index)=><div key={`${clientId}:${days}:${index}`}
          ref={index === messages.length - 1 ? latestReply : undefined}
          tabIndex={index === messages.length - 1 ? -1 : undefined}
          className="scroll-mt-24 rounded-xl">
          {index===messages.length-1?<CompassResponse message={message}/>:<details className="mb-4 rounded-xl border border-dash-border bg-dash-card p-3"><summary className="min-h-11 cursor-pointer font-semibold">Earlier: {message.question}</summary><CompassResponse message={message}/></details>}
        </div>)}
        {busy&&<div className="flex items-center gap-3"><p className="nre-compass-loading" role="status">Reading your saved evidence…</p><button type="button" className="nre-report-action-secondary" onClick={cancelRequest}>Cancel</button></div>}
        {error && <div className="nre-compass-error" role="alert">
          <p>{error}</p>
          {!current && <button type="button" className="mt-2 min-h-11 underline"
            onClick={() => void ask("Give me a performance briefing", true)}>Retry briefing</button>}
        </div>}
        <form className="nre-compass-composer" onSubmit={e=>{e.preventDefault();void ask(question);}}><label htmlFor="compass-question">Ask about this client</label><textarea id="compass-question" rows={3} maxLength={800} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="What changed, and where should I focus next?"/><div><span>{question.length}/800</span><button type="submit" className="nre-report-action-primary" disabled={busy||!question.trim()}>Ask Compass</button></div><p>Answers use saved data, not a live provider sync. Your question may be processed by our AI provider. No actions are taken automatically. This page session keeps the conversation; your saved decisions stay in the decision journal.</p></form>
      </section><aside className="nre-compass-evidence" aria-label="Compass evidence and saved decisions"><section><div className="flex items-center justify-between gap-2"><h2>Evidence coverage</h2><button className="min-h-11 text-sm text-dash-accent underline" type="button" disabled={!current} onClick={()=>void copyBrief()}>{copied?"Copied":"Copy briefing"}</button></div><p>Each source keeps its own dates, timezone and attribution rules.</p>{current?.context.sources.map(source=><article key={source.id}><div className="flex items-center justify-between gap-2"><h3>{source.name}</h3><span className={`nre-compass-status nre-compass-status-${source.status}`}>{source.status==="ready"?"Current":source.status==="missing"?"Not ready":source.status==="partial"?"Data limits":"Needs refresh"}</span></div><p>{source.note}</p>{source.current&&<p>{source.current.startIso} – {source.current.endIso}<br/>{source.timezone}</p>}{source.checkedAt&&<p>Checked {stamp(source.checkedAt)}</p>}<Link href={source.href}>Open dashboard →</Link></article>)??<p>Choose a client to read available evidence.</p>}</section>
        <section><h2>Decision memory</h2><p>Previously recorded changes for this client’s current Meta account. These are observations, not proof of causal improvement.</p>{current?.context.decisions.length?current.context.decisions.map(d=><article key={d.id}><h3>{d.change}</h3><p>{stamp(d.date)} · {d.status}<br/>{d.target}{d.assessment?` · Review: ${d.assessment}`:" · No saved assessment"}</p></article>):<p>No saved decisions available for this account yet.</p>}<Link href={`/performance/meta-ads?client=${encodeURIComponent(clientId)}#journal-panel-${encodeURIComponent(clientId)}`}>Open decision journal →</Link></section>
        <section className="nre-compass-boundary"><h2>A clear view, with honest limits</h2><p>Compass reads saved Meta, GA4, Search Console and CRM outcome evidence. CRM cohorts keep their own dates and outcome windows. Daily owner briefings are optional. Social evidence and durable chat history are not included yet. Recorded sales do not establish profit, cash flow or future growth.</p></section>
      </aside></div>
    </>}
  </div>;
}

/** Keep the latest answer visible; earlier replies remain available without a long phone scroll. */
function CompassResponse({message}:{message:{question:string;answer:CompassAnswer}}) {
  return (<article className="nre-compass-answer"><p className="nre-compass-question">{message.question}</p><p className="nre-compass-answer-label">Compass · {message.answer.method} · {stamp(message.answer.context.checkedAt)}</p><p className="nre-compass-answer-text">{message.answer.text}</p>
          <div className="nre-compass-findings">{message.answer.findings.map(finding=>{const source=message.answer.context.sources.find(s=>s.id===finding.sourceId)!;return <section key={finding.id} className={`nre-compass-finding nre-compass-finding-${finding.tone}`}><span className="nre-compass-source-label">{source.name} · {finding.tone==="positive"?"Higher activity":finding.tone==="attention"?"Worth reviewing":"Context"}</span><h3>{finding.title}</h3><p><strong>{source.id==="crm"?"Recorded outcomes":"What changed"}</strong><br/>{finding.evidence}</p>{finding.meaning&&<p className="mt-2"><strong>Why it matters</strong><br/>{finding.meaning}</p>}<details><summary>Show evidence</summary><p>Selected: {source.current?.startIso} – {source.current?.endIso}<br/>Previous: {source.previous?`${source.previous.startIso} – ${source.previous.endIso}`:"No comparable prior cohort"}<br/>Timezone: {source.timezone}<br/>Source checked: {source.checkedAt?stamp(source.checkedAt):"Unknown"}</p><Link href={source.href}>Open source dashboard →</Link></details>{source.status==="ready" && source.checkedAt && <SaveReportEvidence client={{id:message.answer.context.client.id,accountName:message.answer.context.client.name}} input={{kind:"COMPASS",days:message.answer.context.days,finding:finding.id,checkedAt:source.checkedAt}}/>}</section>;})}</div>
          {!!message.answer.nextSteps.length&&<section className="nre-compass-next"><h3>Next actions</h3><ul>{message.answer.nextSteps.map(step=><li key={step}>{step}</li>)}</ul></section>}
          <details className="nre-compass-limits"><summary>What this answer cannot establish</summary><ul>{message.answer.limitations.map(limit=><li key={limit}>{limit}</li>)}</ul></details>
        </article>);
}
