"use client";
import { useCallback, useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { startMonitor } from "@/lib/rum/browser";

export default function SiteVitals() {
  const path = usePathname();
  const query = useSearchParams();
  const active = useRef<ReturnType<typeof startMonitor> | null>(null);
  const report = useCallback<Parameters<typeof useReportWebVitals>[0]>(metric => {
    active.current?.vital(metric);
  }, []);
  useReportWebVitals(report);
  useEffect(() => {
    active.current = startMonitor();
    return () => {
      active.current?.stop();
      active.current = null;
    };
  }, []);
  useEffect(() => {
    try { active.current?.visit(); } catch { /* optional browser features */ }
  }, [path, query]);
  return null;
}
