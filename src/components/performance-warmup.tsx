"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  preparePerformanceDefaults,
  type PerformanceWarmupClient,
} from "@/lib/prepare-performance-defaults";
import { warmSocialPerformance } from "./social/session-cache";
import { usePerformanceCache } from "./performance-cache-provider";
export function PerformanceWarmup({
  clients,
}: {
  clients: PerformanceWarmupClient[];
}) {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const changed = () => setRevision((v) => v + 1);
    window.addEventListener("nextreport:connections-changed", changed);
    return () =>
      window.removeEventListener("nextreport:connections-changed", changed);
  }, []);
  const cache = usePerformanceCache();
  const pathname = usePathname();
  useEffect(() => {
    // Warm only the active dashboard and client, never every account at sign-in.
    if (!pathname?.startsWith("/performance/")) return;
    const selectedId = new URLSearchParams(window.location.search).get("client");
    const selected = clients.find(c => c.id === selectedId) ?? clients[0];
    void cache.once(`dashboard-defaults:${pathname}:${selected?.id ?? "none"}`, async () => {
      await Promise.allSettled([
        ...(pathname === "/performance/social" ? [warmSocialPerformance(cache.owner, { days: 30 })] : []),
        ...(pathname !== "/performance/social" && selected ? [preparePerformanceDefaults(cache.owner, [selected])] : []),
      ]);
    });
  }, [clients, cache, revision, pathname]);
  return null;
}
