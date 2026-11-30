import { prisma } from "./prisma";
import { encryptMetaToken, decryptMetaToken } from "./meta-token-storage";
import { ServiceError } from "./service-error";
import { attachSharedMetaProfile } from "./client-provider-connections";
export function metaProfileValues(
  credentials: string,
): Record<string, unknown> {
  try {
    const values = JSON.parse(decryptMetaToken(credentials));
    if (typeof values.metaConnectedUserId !== "string") throw Error();
    return values;
  } catch {
    return {};
  }
}
export async function saveSharedMetaProfile(
  userId: string,
  data: Record<string, unknown>,
  allowFirstDefault = true,
) {
  const externalId =
    typeof data.metaConnectedUserId === "string"
      ? data.metaConnectedUserId
      : "";
  if (!externalId)
    throw new ServiceError("Meta did not return a Facebook profile ID.", 400);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    const existing = await tx.sharedMetaProfile.findUnique({where:{userId_externalId:{userId,externalId}},select:{id:true}});
    if (
      user.metaConnectedUserId === externalId ||
      (allowFirstDefault && !user.metaConnectedUserId && !existing)
    ) {
      await tx.user.update({ where: { id: userId }, data });
      return "default";
    }
    const profile = await tx.sharedMetaProfile.upsert({
      where: { userId_externalId: { userId, externalId } },
      create: {
        userId,
        externalId,
        credentials: encryptMetaToken(JSON.stringify(data)),
      },
      update: { credentials: encryptMetaToken(JSON.stringify(data)) },
    });
    return profile.id;
  });
}
export async function chooseClientMetaProfile(
  userId: string,
  clientId: string,
  profileId: string,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Client" WHERE "id"=${clientId} AND "userId"=${userId} FOR UPDATE`;
    const client = await tx.client.findFirst({
      where: { id: clientId, userId },
      select: { id: true },
    });
    if (!client) throw new ServiceError("Not found", 404);
    const current = await tx.clientProviderConnection.findUnique({
      where: { clientId_provider: { clientId, provider: "meta" } },
    });
    const oldId = current
      ? (current.sharedMetaProfileId ?? "client")
      : "default";
    if (oldId === profileId) return;
    if (profileId === "default") {
      const owner = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (!owner.metaAdsEnabled || !owner.metaAccessToken)
        throw new ServiceError(
          "Reconnect the default Facebook profile first.",
          409,
        );
      await tx.clientProviderConnection.deleteMany({
        where: { clientId, provider: "meta" },
      });
    } else {
      const profile = await tx.sharedMetaProfile.findFirst({
        where: { id: profileId, userId },
      });
      if (!profile) throw new ServiceError("Not found", 404);
      const values = metaProfileValues(profile.credentials);
      if (!values.metaAdsEnabled || !values.metaAccessToken)
        throw new ServiceError("Reconnect this Facebook profile first.", 409);
      const data = {
        sharedMetaProfileId: profile.id,
        externalId: profile.externalId,
        credentials: encryptMetaToken(
          JSON.stringify({ metaAdsEnabled: false, metaAccessToken: null }),
        ),
      };
      await tx.clientProviderConnection.upsert({
        where: { clientId_provider: { clientId, provider: "meta" } },
        create: { clientId, provider: "meta", ...data },
        update: data,
      });
    }
    const updated = await tx.client.updateMany({
      where: { id: clientId, userId },
      data: {
        hasProviderConnections: true,
        metaAdAccountId: null,
        metaAdAccountName: null,
        budgetMonitorSnapshot: null,
      },
    });
    if (!updated.count) throw new ServiceError("Not found", 404);
  });
}
export async function resolveExplicitMetaProfile<T extends object | null>(
  user: T,
  userId: string,
  profileId: string | null,
): Promise<T> {
  if (!user || !profileId || profileId === "default") return user;
  const profile = await prisma.sharedMetaProfile.findFirst({
    where: { id: profileId, userId },
  });
  if (!profile) throw new ServiceError("Not found", 404);
  return attachSharedMetaProfile(user, profile);
}
