import { forEachConcurrent } from "./for-each-concurrent";
import {
  loadMetaBudget,
  loadMetaRange,
  loadPerformanceRange,
} from "./performance-jobs";
import { prepareMetaSections } from "./meta-section-preparation";
export type PerformanceWarmupClient = {
  id: string;
  accountName: string;
  metaAdAccountId?: string | null;
  ga4PropertyId?: string | null;
  gscSiteUrl?: string | null;
};
/** Fixed initial ranges; navigation and unapplied selections never trigger work here. */
export async function preparePerformanceDefaults(
  owner: string,
  clients: PerformanceWarmupClient[],
) {
  await forEachConcurrent(clients, 2, async (c) => {
    await Promise.allSettled([
      ...(c.metaAdAccountId
        ? [
            loadMetaBudget(owner, c.id),
            loadMetaRange(owner, c.id, { days: 7 }, false, true).then((rows) =>
              prepareMetaSections(owner, c.id, rows),
            ),
          ]
        : []),
      ...(c.ga4PropertyId
        ? [loadPerformanceRange(owner, "website", c.id, { days: 30 })]
        : []),
      ...(c.gscSiteUrl
        ? [loadPerformanceRange(owner, "search", c.id, { days: 30 })]
        : []),
    ]);
  });
}
