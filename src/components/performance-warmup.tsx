"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { usePerformanceSearch } from "@/hooks/use-performance-navigation";
import { readPerformancePeriod } from "@/lib/performance-navigation";
import { performanceClientSlugs } from "@/lib/performance-client-slug";
import { loadMetaRange, loadPerformanceRange,loadMetaBudget } from "@/lib/performance-jobs";
import { warmSocialPerformance } from "./social/session-cache";
import { usePerformanceCache } from "./performance-cache-provider";
export function PerformanceWarmup({
  clients,
}: {
  clients: { id: string; accountName: string }[];
}) {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const changed = () => setRevision((v) => v + 1);
    window.addEventListener("nextreport:connections-changed", changed);
    return () =>
      window.removeEventListener("nextreport:connections-changed", changed);
  }, []);
  const cache = usePerformanceCache(),
    path = usePathname(),
    search = usePerformanceSearch();
  useEffect(() => {
    const params = new URLSearchParams(search),
      token = params.get("client") ?? params.get("contextClient"),
      slugs = performanceClientSlugs(clients),
      client = clients.find((c) => c.id === token || slugs.get(c.id) === token),
      period = readPerformancePeriod(search) ?? { days: 7 };
    const work: Promise<unknown>[] = [
      warmSocialPerformance(
        cache.owner,
        path.endsWith("/social") ? period : { days: 7 },
      ),
    ];
    if (client)
      work.push(
        loadMetaBudget(cache.owner,client.id),        loadMetaRange(
          cache.owner,
          client.id,
          path.endsWith("/meta-ads") ? period : { days: 7 },
          false,
          true,
        ),
        loadPerformanceRange(
          cache.owner,
          "website",
          client.id,
          path.endsWith("/google-analytics") ? period : { days: 7 },
        ),
        loadPerformanceRange(
          cache.owner,
          "search",
          client.id,
          path.endsWith("/search-console") ? period : { days: 7 },
        ),
      );
    void Promise.allSettled(work);
  }, [clients, cache, path, search, revision]);
  return null;
}
