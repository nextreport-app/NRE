import { randomUUID } from "node:crypto";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import {
  clientDeliverySettingsSchema,
  type ClientDeliverySettings,
} from "./model";
export function deliveryProfileView(
  row:
    | { settingsJson: string; version: string; updatedAt: Date }
    | null
    | undefined,
) {
  if (!row) return null;
  let parsed;
  try {
    parsed = clientDeliverySettingsSchema.safeParse(
      JSON.parse(row.settingsJson),
    );
  } catch {
    throw new ServiceError(
      "Saved delivery settings need review. Contact support before using these defaults.",
      409,
    );
  }
  if (!parsed.success)
    throw new ServiceError(
      "Saved delivery settings need review. Contact support before using these defaults.",
      409,
    );
  return {
    settings: parsed.data,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
  };
}
export async function getClientDeliveryProfile(
  clientId: string,
  userId: string,
) {
  const client = await prisma.client.findFirst({
    where: { id: clientId, userId },
    select: { deliveryProfile: true },
  });
  if (!client) throw new ServiceError("Not found", 404);
  return deliveryProfileView(client.deliveryProfile);
}
export async function saveClientDeliveryProfile(
  clientId: string,
  userId: string,
  settings: ClientDeliverySettings,
  expectedVersion: string | null,
) {
  // Validate service callers as well as API callers. This never changes an email intent or report schedule.
  const safe = clientDeliverySettingsSchema.parse(settings),
    serialized = JSON.stringify(safe);
  return prisma.$transaction(async (tx) => {
    const owned = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "Client" WHERE id=${clientId} AND "userId"=${userId} FOR UPDATE`;
    if (!owned.length) throw new ServiceError("Not found", 404);
    const existing = await tx.clientReportDeliveryProfile.findUnique({
      where: { clientId },
    });
    // A successful write whose response was lost can be retried without a new version or duplicate side effect.
    if (existing?.settingsJson === serialized)
      return deliveryProfileView(existing);
    if (expectedVersion !== (existing?.version ?? null))
      throw new ServiceError(
        "These delivery settings changed in another tab. Reload the saved settings before replacing them.",
        409,
      );
    const data = { settingsJson: serialized, version: randomUUID() };
    return deliveryProfileView(
      existing
        ? await tx.clientReportDeliveryProfile.update({
            where: { clientId },
            data,
          })
        : await tx.clientReportDeliveryProfile.create({
            data: { clientId, ...data },
          }),
    );
  });
}
