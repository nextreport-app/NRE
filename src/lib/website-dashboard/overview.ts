import { WEBSITE_REFRESH_COOLDOWN_MS } from "./cache-policy";
import { resolveClientUserFromConnections } from "@/lib/client-provider-connections";
import { performanceClientSlugs } from "@/lib/performance-client-slug";
import { prisma } from "@/lib/prisma";
import { websiteConnectionKey } from "./service";
import { parseWebsiteSnapshot, websiteRequestedRange, websiteSnapshotFresh } from "./model";

/** Per-request only. Keep grants, connection keys and the effective user on the server. */
export async function readWebsiteOverview(
  ownerId: string,
  requested: string | null,
  { initialPage = false }: { initialPage?: boolean } = {},
) {
  const detail = initialPage && !!requested;
  const [user, clients] = await Promise.all([
    prisma.user.findUnique({
      where: { id: ownerId },
      select: { ga4Enabled: true, ga4RefreshToken: true, ga4ConnectedEmail: true },
    }),
    prisma.client.findMany({
      where: { userId: ownerId, ...(detail ? { id: requested } : {}) },
      orderBy: { accountName: "asc" },
      select: {
        id: true,
        userId: true,
        hasProviderConnections: true,
        accountName: true,
        ga4PropertyId: true,
        ga4PropertyName: true,
        providerConnections: { where: { provider: "ga4" } },
      },
    }),
  ]);
  const selected = requested ? clients.find(c => c.id === requested) : undefined;
  if (requested && !selected) return null;

  // A nested select batches every client into a single relation query. GA4
  // never uses a shared Meta profile. A malformed shared grant fails closed.
  const slugs = !requested ? performanceClientSlugs(clients) : null;
  const cards = clients.map(client => {
    const account = resolveClientUserFromConnections(
      user,
      client,
      client.providerConnections.map(row => ({ ...row, sharedMetaProfile: null })),
    );
    return {
      account,
      card: {
        id: client.id,
        name: client.accountName,
        slug: slugs?.get(client.id),
        connected: !!account?.ga4Enabled && !!account.ga4RefreshToken,
        propertyId: client.ga4PropertyId,
        propertyName: client.ga4PropertyName,
      },
    };
  });
  const selectedCard = cards.find(({ card }) => card.id === requested);
  const connected = selectedCard
    ? selectedCard.card.connected
    : cards.some(({ card }) => card.connected) || !!user?.ga4RefreshToken;
  const account = selectedCard ? selectedCard.account : user;
  const scope = connected && selected?.ga4PropertyId && account?.ga4RefreshToken
    ? {
        clientId: selected.id,
        propertyId: selected.ga4PropertyId,
        connectionKey: websiteConnectionKey(account.ga4RefreshToken),
      }
    : null;
  const select = {
    days: true, propertyId: true, dataJson: true, error: true, leaseUntil: true, lastAttemptAt: true,
  } as const;
  // A direct visit needs just the default window, or the next best one for
  // the property timezone. Keep the full set available to the refresh API.
  const records = scope
    ? await prisma.websiteDashboardSnapshot.findMany({
        where: { ...scope, ...(detail ? { days: { in: [30, 7, 0] } } : {}) },
        ...(detail ? { orderBy: { days: "desc" as const }, take: 1 } : {}),
        select,
      })
    : [];
  const now = new Date();
  const snapshots = [];
  for (const record of records) {
    const { days } = record;
    if (days !== 0 && days !== 7 && days !== 30) continue;
    const data = parseWebsiteSnapshot(record.dataJson, record.propertyId, days);
    const range = days === 0 ? websiteRequestedRange(record.dataJson) : null;
    snapshots.push({
      rangeStart: range?.startIso ?? null,
      rangeEnd: range?.endIso ?? null,
      days,
      data,
      error: record.error,
      fresh: !record.error && websiteSnapshotFresh(data, now),
      refreshing: !!record.leaseUntil && record.leaseUntil > now,
      retryAfter: record.lastAttemptAt ? record.lastAttemptAt.getTime() + WEBSITE_REFRESH_COOLDOWN_MS : 0,
    });
    if (detail && data) break;
    // Only a corrupt/incomplete first record needs a second query. Preserve
    // its retry state as well as the first valid fallback, in that order.
    if (detail && scope && snapshots.length === 1 && days !== 0) {
      records.push(...await prisma.websiteDashboardSnapshot.findMany({
        where: { ...scope, days: { in: days === 30 ? [7, 0] : [0] } },
        orderBy: { days: "desc" }, select,
      }));
    }
  }
  return {
    clients: cards.map(({ card }) => card),
    selectedClientId: selected?.id ?? null,
    connected,
    connectedEmail: !initialPage && connected ? account?.ga4ConnectedEmail ?? null : null,
    snapshots,
  };
}

export type WebsiteOverview = NonNullable<Awaited<ReturnType<typeof readWebsiteOverview>>>;
