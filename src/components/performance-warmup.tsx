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
    if (pathname === "/compass" || pathname?.startsWith("/compass/")) return;
    void cache.once("dashboard-defaults", async () => {
      await Promise.allSettled([
        warmSocialPerformance(cache.owner, { days: 30 }),
        preparePerformanceDefaults(cache.owner, clients),
      ]);
    });
  }, [clients, cache, revision, pathname]);
  return null;
}
