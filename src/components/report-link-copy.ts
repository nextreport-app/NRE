import { useSyncExternalStore } from "react";
import { buildShareReportAbsoluteUrl } from "@/lib/report-share-url";

type Status = "copied" | "failed";

// Library rows mount independently, but there is only one clipboard.
// Keep only transient feedback here, never the shared URL or token.
const listeners = new Set<() => void>();
let feedback: { id: string; status: Status } | null = null;
let expiry: ReturnType<typeof setTimeout> | undefined;
let latest = 0;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(value: typeof feedback) {
  feedback = value;
  listeners.forEach(listener => listener());
}

export function reportLinkStatus(id?: string) {
  return feedback && feedback.id === id ? feedback.status : null;
}

export function useReportLinkStatus(id?: string) {
  return useSyncExternalStore(subscribe, () => reportLinkStatus(id), () => null);
}

export async function copyReportLink(id: string, token: string) {
  const attempt = ++latest;
  clearTimeout(expiry);
  publish(null);
  try {
    await navigator.clipboard.writeText(buildShareReportAbsoluteUrl(token));
  } catch {
    if (attempt === latest) publish({ id, status: "failed" });
    return;
  }

  if (attempt !== latest) return;
  publish({ id, status: "copied" });
  expiry = setTimeout(() => publish(null), 2000);
}
