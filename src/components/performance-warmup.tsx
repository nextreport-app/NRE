"use client";
import { prepareMetaSections } from "@/lib/meta-section-preparation";
import { forEachConcurrent } from "@/lib/for-each-concurrent";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { usePerformanceSearch } from "@/hooks/use-performance-navigation";
import { readPerformancePeriod } from "@/lib/performance-navigation";
import { performanceClientSlugs } from "@/lib/performance-client-slug";
import {
  loadMetaRange,
  loadPerformanceRange,
  loadMetaBudget,
} from "@/lib/performance-jobs";
import { warmSocialPerformance } from "./social/session-cache";
import { usePerformanceCache } from "./performance-cache-provider";
export function PerformanceWarmup({
  clients,
}: {
  clients: {
    id: string;
    accountName: string;
    metaAdAccountId?: string | null;
    ga4PropertyId?: string | null;
    gscSiteUrl?: string | null;
  }[];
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
    const targets = client
      ? [client]
      : clients.filter(
          (c) => c.metaAdAccountId || c.ga4PropertyId || c.gscSiteUrl,
        );
    work.push(
      forEachConcurrent(targets, 2, async (c) => {
        await Promise.allSettled([
          loadMetaBudget(cache.owner, c.id),
          loadMetaRange(
            cache.owner,
            c.id,
            client && path.endsWith("/meta-ads") ? period : { days: 7 },
            false,
            true,
          ).then((rows) =>
            client ? prepareMetaSections(cache.owner, c.id, rows) : undefined,
          ),
          loadPerformanceRange(
            cache.owner,
            "website",
            c.id,
            client && path.endsWith("/google-analytics") ? period : { days: 7 },
          ),
          loadPerformanceRange(
            cache.owner,
            "search",
            c.id,
            client && path.endsWith("/search-console") ? period : { days: 7 },
          ),
        ]);
      }),
    );
    void Promise.allSettled(work);
  }, [clients, cache, path, search, revision]);
  return null;
}
