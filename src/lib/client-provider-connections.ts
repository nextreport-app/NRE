import { prisma } from "./prisma";
import {
  encryptMetaToken,
  decryptMetaToken,
  isEncryptedMetaToken,
} from "./meta-token-storage";
import { ServiceError } from "./service-error";
import type { Prisma } from "@/generated/prisma/client";
export const providerKeys = [
  "ga4",
  "gsc",
  "meta",
  "google-ads",
  "tiktok",
  "google-drive",
] as const;
export type ClientProvider = (typeof providerKeys)[number];
const prefixes: Record<ClientProvider, string> = {
  ga4: "ga4",
  gsc: "gsc",
  meta: "meta",
  "google-ads": "googleAds",
  tiktok: "tiktok",
  "google-drive": "google",
};
const scopes = Symbol("client-provider-scopes");
type Scope = {
  id: string;
  credentials: string;
  values: Record<string, unknown>;
  sharedMeta?: { id: string; credentials: string; userId: string };
  directShared?: boolean;
};
type Scoped = { [scopes]?: Partial<Record<ClientProvider, Scope>> };
export type ConnectionClient = {
  id: string;
  userId: string;
  hasProviderConnections?: boolean;
  ga4PropertyId?: string | null;
  gscSiteUrl?: string | null;
};
type ProviderConnection = Prisma.ClientProviderConnectionGetPayload<{
  include: { sharedMetaProfile: true };
}>;
export function providerOf(data: Record<string, unknown>): ClientProvider {
  const key = Object.keys(data)[0] ?? "";
  const provider = providerKeys.find((p) => key.startsWith(prefixes[p]));
  if (
    !provider ||
    Object.keys(data).some((k) => !k.startsWith(prefixes[provider]))
  )
    throw new ServiceError("Invalid provider credential update.", 400);
  return provider;
}
function unavailable(provider: ClientProvider): Record<string, unknown> {
  const prefix = prefixes[provider];
  return {
    [`${prefix}${provider === "meta" || provider === "tiktok" ? "AdsEnabled" : provider === "google-drive" ? "DriveEnabled" : "Enabled"}`]: false,
    [`${prefix}AccessToken`]: null,
    [`${prefix}RefreshToken`]: null,
    [`${prefix}ConnectedEmail`]: null,
    [`${prefix}ConnectedName`]: null,
    ...(provider === "meta" ? { metaConnectedUserId: null } : {}),
  };
}
function decode(credentials: string): Record<string, unknown> {
  if (!isEncryptedMetaToken(credentials))
    throw new ServiceError("Reconnect this client’s provider connection.", 409);
  const values = JSON.parse(decryptMetaToken(credentials));
  for (const key of ["metaTokenExpiresAt", "tiktokTokenExpiresAt"])
    if (values[key]) values[key] = new Date(values[key]);
  return values;
}
/** Only resolve after validating client ownership. Never expose this effective user as page props. */
export async function resolveClientUser<T extends object | null>(
  user: T,
  client: ConnectionClient,
): Promise<T> {
  if (!user) return user;
  const rows = client.hasProviderConnections
    ? await prisma.clientProviderConnection.findMany({
        where: { clientId: client.id, client: { userId: client.userId } },
        include: { sharedMetaProfile: true },
      })
    : [];
  return resolveClientUserFromConnections(user, client, rows);
}

/** Reuse owner-scoped, preloaded rows without a query for every client card. Server-only values. */
export function resolveClientUserFromConnections<T extends object | null>(
  user: T,
  client: ConnectionClient,
  connections: readonly ProviderConnection[],
): T {
  if (!user) return user;
  const resolved = { ...user } as T & Scoped;
  const metadata: Scoped[typeof scopes] = {};
  for (const row of client.hasProviderConnections ? connections : []) {
    if (row.clientId !== client.id) continue;
    if (!providerKeys.includes(row.provider as ClientProvider)) continue;
    const provider = row.provider as ClientProvider;
    let values: Record<string, unknown>;
    try {
      if (
        row.sharedMetaProfileId &&
        (provider !== "meta" ||
          !row.sharedMetaProfile ||
          row.sharedMetaProfile.userId !== client.userId)
      )
        throw Error();
      values = decode(row.sharedMetaProfile?.credentials ?? row.credentials);
      if (providerOf(values) !== provider) throw Error();
    } catch {
      values = unavailable(provider);
    }
    // A damaged override stays disconnected; it must never inherit another identity's tokens.

    Object.assign(resolved, values);
    metadata[provider] = {
      id: row.id,
      credentials: row.credentials,
      values,
      ...(row.sharedMetaProfile
        ? {
            sharedMeta: {
              id: row.sharedMetaProfile.id,
              credentials: row.sharedMetaProfile.credentials,
              userId: client.userId,
            },
          }
        : {}),
    };
  }
  // An agency grant is not a client's setup. Keep existing resource links
  // working, but require explicit OAuth for each unconfigured client.
  if (!metadata.ga4 && !client.ga4PropertyId)
    Object.assign(resolved, unavailable("ga4"));
  if (!metadata.gsc && !client.gscSiteUrl)
    Object.assign(resolved, unavailable("gsc"));
  Object.defineProperty(resolved, scopes, { value: metadata });
  return resolved;
}
export function clientProviderIsScoped(user: object, provider: ClientProvider) {
  return !!(user as Scoped)[scopes]?.[provider];
}
/** Refresh tokens must be saved to the exact credential row they came from. No global fallback on a race. */
export async function updateResolvedProviderUser(
  args: { where: { id: string }; data: Prisma.UserUpdateInput },
  user: object,
) {
  const provider = providerOf(args.data as Record<string, unknown>),
    scope = (user as Scoped)[scopes]?.[provider];
  if (!scope) {
    const values = user as Record<string, unknown>;
    const prefix = prefixes[provider];
    const tokenKey = values[`${prefix}RefreshToken`]
      ? `${prefix}RefreshToken`
      : `${prefix}AccessToken`;
    const token = values[tokenKey];
    // A refresh started on the agency grant cannot overwrite a newly connected identity.
    return prisma.user.update({
      ...args,
      where: {
        ...args.where,
        ...(typeof token === "string" ? { [tokenKey]: token } : {}),
      },
    });
  }
  if (scope.sharedMeta) {
    const values = { ...scope.values, ...args.data };
    const credentials = encryptMetaToken(JSON.stringify(values));
    const saved = await prisma.sharedMetaProfile.updateMany({
      where: {
        id: scope.sharedMeta.id,
        userId: args.where.id,
        credentials: scope.sharedMeta.credentials,
      },
      data: { credentials },
    });
    if (!saved.count)
      throw new ServiceError(
        "This Facebook profile changed. Reload and try again.",
        409,
      );
    scope.sharedMeta.credentials = credentials;
    scope.values = values;
    return saved;
  }
  const values = { ...scope.values, ...args.data };
  const credentials = encryptMetaToken(JSON.stringify(values));
  const result = await prisma.clientProviderConnection.updateMany({
    where: {
      id: scope.id,
      credentials: scope.credentials,
      client: { userId: args.where.id },
    },
    data: { credentials },
  });
  if (!result.count)
    throw new ServiceError(
      "This client's connection changed. Reload and try again.",
      409,
    );
  scope.credentials = credentials;
  scope.values = values;
  return result;
}
export async function saveClientProvider(
  userId: string,
  clientId: string,
  provider: ClientProvider,
  data: Record<string, unknown>,
) {
  if (providerOf(data) !== provider)
    throw new ServiceError("Invalid connection", 400);
  await prisma.$transaction(async (tx) => {
    const owned = await tx.client.updateMany({
      where: { id: clientId, userId },
      data: { hasProviderConnections: true },
    });
    if (!owned.count) throw new ServiceError("Not found", 404);
    await tx.clientProviderConnection.upsert({
      where: { clientId_provider: { clientId, provider } },
      create: {
        clientId,
        provider,
        externalId:
          typeof data.metaConnectedUserId === "string"
            ? data.metaConnectedUserId
            : null,
        credentials: encryptMetaToken(JSON.stringify(data)),
      },
      update: {
        ...(provider === "meta" ? { sharedMetaProfileId: null } : {}),
        externalId:
          typeof data.metaConnectedUserId === "string"
            ? data.metaConnectedUserId
            : null,
        credentials: encryptMetaToken(JSON.stringify(data)),
      },
    });
    // A different identity must explicitly choose its own assets. Never infer by name.
    if (provider === "gsc") {
      await tx.client.update({
        where: { id: clientId },
        data: { gscSiteUrl: null },
      });
      await tx.searchConsoleSnapshot.deleteMany({ where: { clientId } });
    }
    if (provider === "ga4") {
      await tx.client.update({
        where: { id: clientId },
        data: { ga4PropertyId: null, ga4PropertyName: null },
      });
      await tx.websiteDashboardSnapshot.deleteMany({ where: { clientId } });
    }
    if (provider === "meta")
      await tx.client.update({
        where: { id: clientId },
        data: { metaAdAccountId: null, metaAdAccountName: null },
      });
    if (provider === "google-drive")
      await tx.client.update({
        where: { id: clientId },
        data: { lastDriveFolderId: null, lastDriveFolderName: null },
      });
  });
}
export async function resolveClientUserById<T extends object | null>(
  user: T,
  userId: string,
  clientId?: string | null,
): Promise<T> {
  if (!clientId) return user;
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      userId: true,
      hasProviderConnections: true,
      ga4PropertyId: true,
      gscSiteUrl: true,
    },
  });
  if (!client || client.userId !== userId)
    throw new ServiceError("Not found", 404);
  return resolveClientUser(user, client);
}
export function clientProviderGuard(user: object, provider: ClientProvider) {
  const scope = (user as Scoped)[scopes]?.[provider];
  return scope && !scope.directShared
    ? {
        id: scope.id,
        credentials: scope.credentials,
        ...(scope.sharedMeta
          ? {
              sharedMetaProfile: {
                id: scope.sharedMeta.id,
                userId: scope.sharedMeta.userId,
                credentials: scope.sharedMeta.credentials,
              },
            }
          : {}),
      }
    : null;
}
export async function clientProviderSummaries(
  user: object,
  client: ConnectionClient,
) {
  const effective = (await resolveClientUser(user, client)) as Record<
    string,
    unknown
  >;
  return providerKeys.map((provider) => {
    const prefix = prefixes[provider],
      scoped = clientProviderIsScoped(effective, provider);
    const label =
      effective[`${prefix}ConnectedEmail`] ??
      effective[`${prefix}ConnectedName`] ??
      null;
    const token =
      effective[`${prefix}RefreshToken`] ?? effective[`${prefix}AccessToken`];
    return {
      provider,
      scoped,
      connected: !!token,
      label: typeof label === "string" ? label : null,
    };
  });
}

/** Guard asset writes against an OAuth profile replacement while a provider request runs. */
export function clientProviderWriteWhere(
  user: object,
  provider: ClientProvider,
): Prisma.ClientWhereInput {
  const scoped = clientProviderGuard(user, provider);
  if (scoped) return { providerConnections: { some: { ...scoped, provider } } };
  const values = user as Record<string, unknown>;
  const prefix = prefixes[provider];
  const key = values[`${prefix}RefreshToken`]
    ? `${prefix}RefreshToken`
    : `${prefix}AccessToken`;
  return {
    providerConnections: { none: { provider } },
    user: { [key]: values[key] ?? null },
  };
}

/** Account-level listing uses one explicitly owned saved profile, without changing any client. */
export function attachSharedMetaProfile<T extends object>(
  user: T,
  profile: { id: string; userId: string; credentials: string },
): T {
  let values: Record<string, unknown>;
  try {
    values = decode(profile.credentials);
    if (providerOf(values) !== "meta") throw Error();
  } catch {
    values = unavailable("meta");
  }
  const result = { ...user, ...values };
  Object.defineProperty(result, scopes, {
    value: {
      meta: {
        id: "",
        credentials: "",
        values,
        sharedMeta: {
          id: profile.id,
          userId: profile.userId,
          credentials: profile.credentials,
        },
        directShared: true,
      },
    },
  });
  return result as T;
}
export function sharedMetaProfileId(user: object): string | null {
  return (user as Scoped)[scopes]?.meta?.sharedMeta?.id ?? null;
}
