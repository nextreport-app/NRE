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
  const records = connected && selected?.ga4PropertyId && account?.ga4RefreshToken
    ? await prisma.websiteDashboardSnapshot.findMany({
        where: {
          clientId: selected.id,
          propertyId: selected.ga4PropertyId,
          connectionKey: websiteConnectionKey(account.ga4RefreshToken),
        },
        select: { days: true, propertyId: true, dataJson: true, error: true, leaseUntil: true, lastAttemptAt: true },
      })
    : [];
  const now = new Date();
  // For a direct visit parse the default window first, and avoid decoding
  // large custom snapshots unless a property timezone is still needed.
  if (detail) records.sort((a, b) => b.days - a.days);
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
