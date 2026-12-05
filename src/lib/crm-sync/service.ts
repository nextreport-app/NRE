import { randomUUID } from "node:crypto";
import { prisma } from "../prisma";
import {
  encryptMetaToken,
  decryptMetaToken,
  isEncryptedMetaToken,
} from "../meta-token-storage";
import { ServiceError } from "../service-error";
import { getSubscriptionStatus } from "../subscription";
import {
  credentialsSchema,
  configSchema,
  snapshotFresh,
  type Credentials,
  type CrmField,
  type RevenueSnapshot,
} from "./model";
import { providerSession, providerFields, providerRecords } from "./provider";
import { buildRevenueReport, validateConfigFields } from "./report";
import { matchMetaSpend } from "./meta-spend";
import type { CrmSource, Client } from "@/generated/prisma/client";
export function protectCredentials(
  credentials: Credentials,
  clientId: string,
  userId: string,
) {
  try {
    return encryptMetaToken(
      JSON.stringify({ kind: "crm-source-v1", clientId, userId, credentials }),
    );
  } catch {
    throw new ServiceError(
      "CRM credential protection is not configured. Contact support.",
      503,
    );
  }
}
export function openCredentials(
  source: CrmSource,
  userId: string,
): Credentials {
  try {
    if (!isEncryptedMetaToken(source.credentials)) throw Error();
    const value = JSON.parse(decryptMetaToken(source.credentials));
    if (
      value.kind !== "crm-source-v1" ||
      value.clientId !== source.clientId ||
      value.userId !== userId ||
      value.credentials.provider !== source.provider
    )
      throw Error();
    return credentialsSchema.parse(value.credentials);
  } catch {
    throw new ServiceError(
      "Reconnect this client’s CRM to restore protected credentials.",
      409,
    );
  }
}
export function sourceDto(
  source: CrmSource | null,
  client: Pick<Client, "currency" | "timezone" | "metaAdAccountId">,
) {
  if (!source) return null;
  const raw = source.snapshotJson
    ? (JSON.parse(source.snapshotJson) as RevenueSnapshot)
    : null;
  const sameBinding =
    raw?.currency === client.currency &&
    raw?.timezone === client.timezone &&
    raw?.metaAccountId ===
      (client.metaAdAccountId?.replace(/^act_/, "") ?? null);
  const snapshot =
    sameBinding && raw?.sourceVersion === source.version ? raw : null;
  return {
    id: source.id,
    provider: source.provider,
    version: source.version,
    fields: JSON.parse(source.catalogJson) as CrmField[],
    config: source.configJson
      ? configSchema.parse(JSON.parse(source.configJson))
      : null,
    autoSync: source.autoSync,
    lastSyncedAt: source.lastSyncedAt?.toISOString() ?? null,
    lastAttemptAt: source.lastAttemptAt?.toISOString() ?? null,
    error: source.lastError,
    syncing: !!source.leaseUntil && +source.leaseUntil > Date.now(),
    snapshot,
    fresh: snapshotFresh(snapshot, source.version, source.lastError),
    bindingChanged: !!raw && !sameBinding,
  };
}
export async function connectCrm(
  clientId: string,
  userId: string,
  credentials: Credentials,
  expectedVersion: number | null,
) {
  const client = await prisma.client.findFirst({
    where: { id: clientId, userId },
    include: { user: true, crmSource: true },
  });
  if (!client) throw new ServiceError("Not found", 404);
  if (
    !client.user.emailVerified ||
    getSubscriptionStatus(client.user).isBlocked
  )
    throw new ServiceError("A verified active account is required.", 403);
  if ((client.crmSource?.version ?? null) !== expectedVersion)
    throw new ServiceError(
      "The CRM source changed. Reload before reconnecting.",
      409,
    );
  const encrypted = protectCredentials(credentials, clientId, userId),
    session = await providerSession(credentials, Date.now() + 50000),
    fields = await providerFields(session, Date.now() + 40000),
    data = {
      provider: credentials.provider,
      credentials: encrypted,
      catalogJson: JSON.stringify(fields),
      configJson: null,
      snapshotJson: null,
      autoSync: false,
      lastSyncedAt: null,
      lastAttemptAt: null,
      lastError: null,
      leaseToken: null,
      leaseUntil: null,
    };
  if (client.crmSource) {
    const updated = await prisma.crmSource.updateMany({
      where: {
        id: client.crmSource.id,
        version: expectedVersion!,
        client: { userId },
      },
      data: { ...data, version: { increment: 1 } },
    });
    if (!updated.count)
      throw new ServiceError(
        "The CRM source changed. Reload before reconnecting.",
        409,
      );
  } else
    try {
      await prisma.crmSource.create({ data: { clientId, ...data } });
    } catch {
      throw new ServiceError(
        "This CRM connection changed while connecting. Reload and retry.",
        409,
      );
    }
  const source = await prisma.crmSource.findUnique({ where: { clientId } });
  return sourceDto(source, client);
}
export async function syncCrm(
  clientId: string,
  userId: string,
  version: number,
) {
  const client = await prisma.client.findFirst({
    where: { id: clientId, userId },
    include: { user: true, crmSource: true },
  });
  if (!client || !client.crmSource) throw new ServiceError("Not found", 404);
  const source = client.crmSource;
  if (source.version !== version)
    throw new ServiceError(
      "The CRM source changed. Reload before syncing.",
      409,
    );
  if (
    !client.user.emailVerified ||
    getSubscriptionStatus(client.user).isBlocked
  )
    throw new ServiceError("A verified active account is required.", 403);
  if (!source.configJson)
    throw new ServiceError("Confirm the CRM mapping first.");
  const config = configSchema.parse(JSON.parse(source.configJson)),
    fields = JSON.parse(source.catalogJson) as CrmField[];
  validateConfigFields(config, fields, source.provider, client.currency);
  const credentials = openCredentials(source, userId),
    lease = randomUUID(),
    now = new Date();
  const claim = await prisma.crmSource.updateMany({
    where: {
      id: source.id,
      version,
      client: { userId },
      OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
    },
    data: {
      leaseToken: lease,
      leaseUntil: new Date(+now + 180000),
      lastAttemptAt: now,
    },
  });
  if (!claim.count)
    throw new ServiceError(
      "A CRM sync is already running. Wait for it to finish.",
      409,
    );
  try {
    const deadline = Date.now() + 125000,
      session = await providerSession(credentials, deadline),
      selected = Object.values(config.mapping.columns).filter(
        (v): v is string => v !== null,
      ),
      records = await providerRecords(session, selected, deadline);
    let snapshot = buildRevenueReport(
      records,
      config,
      fields,
      {
        provider: credentials.provider,
        version,
        currency: client.currency,
        timezone: client.timezone,
        accountId: client.metaAdAccountId?.replace(/^act_/, "") ?? null,
      },
      now,
    );
    snapshot = await matchMetaSpend(client, snapshot, deadline);
    snapshot = { ...snapshot, checkedAt: new Date().toISOString() };
    const result = await prisma.crmSource.updateMany({
      where: {
        id: source.id,
        version,
        leaseToken: lease,
        client: {
          userId,
          metaAdAccountId: client.metaAdAccountId,
          currency: client.currency,
          timezone: client.timezone,
        },
      },
      data: {
        snapshotJson: JSON.stringify(snapshot),
        lastSyncedAt: new Date(),
        lastError: null,
        leaseToken: null,
        leaseUntil: null,
      },
    });
    if (!result.count)
      throw new ServiceError(
        "The client binding or CRM source changed during sync. Reload and sync again.",
        409,
      );
    const saved = await prisma.crmSource.findUnique({
      where: { id: source.id },
    });
    return sourceDto(saved, client);
  } catch (error) {
    const message =
      error instanceof ServiceError
        ? error.message
        : "CRM sync did not finish. Retry; the prior snapshot was kept.";
    await prisma.crmSource.updateMany({
      where: { id: source.id, version, leaseToken: lease, client: { userId } },
      data: { lastError: message, leaseToken: null, leaseUntil: null },
    });
    throw new ServiceError(
      message,
      error instanceof ServiceError ? error.status : 502,
      error instanceof ServiceError ? error.retryAfter : undefined,
    );
  }
}

export async function refreshCrmFields(
  clientId: string,
  userId: string,
  version: number,
) {
  const client = await prisma.client.findFirst({
    where: { id: clientId, userId },
    include: { user: true, crmSource: true },
  });
  if (!client?.crmSource) throw new ServiceError("Not found", 404);
  const source = client.crmSource;
  if (source.version !== version)
    throw new ServiceError("The CRM source changed. Reload and retry.", 409);
  if (
    !client.user.emailVerified ||
    getSubscriptionStatus(client.user).isBlocked
  )
    throw new ServiceError("A verified active account is required.", 403);
  const session = await providerSession(
      openCredentials(source, userId),
      Date.now() + 50000,
    ),
    fields = await providerFields(session, Date.now() + 40000);
  const updated = await prisma.crmSource.updateMany({
    where: {
      id: source.id,
      version,
      client: { userId },
      OR: [{ leaseUntil: null }, { leaseUntil: { lte: new Date() } }],
    },
    data: {
      catalogJson: JSON.stringify(fields),
      configJson: null,
      snapshotJson: null,
      autoSync: false,
      version: { increment: 1 },
      lastError: null,
      lastSyncedAt: null,
    },
  });
  if (!updated.count)
    throw new ServiceError("Sync/settings changed. Wait, then reload.", 409);
  return sourceDto(
    await prisma.crmSource.findUnique({ where: { id: source.id } }),
    client,
  );
}
