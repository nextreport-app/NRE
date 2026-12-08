/** A shared scale makes the two periods comparable without implying a target. */
export function MetricComparisonBars({current,previous,currentLabel,previousLabel,comparable=true}:{current:number|null|undefined;previous:number|null|undefined;currentLabel:string;previousLabel:string;comparable?:boolean}) {
  if(!comparable||current==null||previous==null||!Number.isFinite(current)||!Number.isFinite(previous)||current<0||previous<0)return null;
  const max=Math.max(current,previous);
  return <div className="mt-3 space-y-2" aria-label="Period comparison">
    {[["Current",current,currentLabel,"#2563eb"],["Previous",previous,previousLabel,"#93c5fd"]].map(([name,value,label,color])=><div key={String(name)}>
      <div className="mb-1 flex justify-between gap-2 text-[11px] text-dash-ink-secondary"><span>{name}</span><span className="tabular-nums">{label}</span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-dash-border/40" aria-hidden="true"><div className="h-full rounded-full" style={{width:`${max?Number(value)/max*100:0}%`,backgroundColor:String(color)}} /></div>
    </div>)}
  </div>;
}
