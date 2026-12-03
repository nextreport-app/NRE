import type {ReactNode} from 'react';
export type CustomizationIconKind='campaign'|'adset'|'ad'|'metrics'|'customize';
export function CustomizationIcon({kind}:{kind:CustomizationIconKind}) {
  const paths:Record<CustomizationIconKind,ReactNode>={
    campaign:<><path d="m3 10 14-5v14L3 14zM7 15l1 6h4l-2-5M20 9l2-1m-2 7 2 1"/></>,
    adset:<><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    ad:<><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/></>,
    metrics:<><path d="M4 20V4m0 16h17M9 16v-5m5 5V7m5 9v-8"/></>,
    customize:<><path d="M3 6h7m4 0h7M3 12h12m4 0h2M3 18h3m4 0h11"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></>,
  };
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</svg>;
}
export function MetaCustomizationSummary({kind,title,status}:{kind:CustomizationIconKind;title:string;status:string}) {
  return <summary className="nre-meta-customization-summary flex min-h-11 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
    <span className="nre-meta-customization-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"><CustomizationIcon kind={kind}/></span>
    <span className="min-w-0 flex-1"><span className="block text-base font-semibold">{title}</span><span className="sr-only"> · </span><span className={`nre-meta-customization-value ${kind==='metrics'&&status==='Recommended by objective'?'nre-meta-recommended':''} mt-1 inline-block max-w-full rounded-full px-2 py-0.5 text-sm`}>{status}</span></span>
    <svg aria-hidden="true" className="nre-meta-customization-chevron h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m9 5 7 7-7 7"/></svg>
  </summary>;
}
