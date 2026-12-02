import type { ReactNode } from "react";
export type SettingsIconKind = "details" | "connections" | "budget" | "history" | "data" | "notifications" | "actions";
export function SettingsSectionIcon({kind}:{kind:SettingsIconKind}) {
 const paths:Record<SettingsIconKind,ReactNode>={
 details:<><circle cx="12" cy="8" r="3"/><path d="M5 21v-2a7 7 0 0 1 14 0v2M4 3h16"/></>,
 connections:<><rect x="2" y="8" width="6" height="8" rx="2"/><rect x="16" y="8" width="6" height="8" rx="2"/><path d="M8 12h8M12 5v14"/></>,
 budget:<><path d="M3 7h18v14H3zM3 7V4h15v3"/><path d="M16 12h5v5h-5z"/></>,
 history:<><path d="M3 11a9 9 0 1 1 3 8M3 4v7h7m2-4v6l4 2"/></>,
 data:<><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 12h8M8 17h5"/></>,
 notifications:<><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
 actions:<><path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></>,
 };
 return <span aria-hidden="true" className={`nre-settings-section-icon nre-settings-section-icon-${kind}`}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</svg></span>;
}
