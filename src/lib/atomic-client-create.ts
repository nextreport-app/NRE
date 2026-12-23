import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "./prisma";
import { getSubscriptionStatus } from "./subscription";
import { ServiceError } from "./service-error";

type ClientCreation = Omit<Prisma.ClientUncheckedCreateInput, "userId" | "id">;

/** Stable, owner-scoped identity lets a lost-response retry find its committed client. */
export function clientCreationId(userId: string, requestId: string) {
  return `c${createHash("sha256").update(JSON.stringify([userId, requestId])).digest("hex").slice(0, 32)}`;
}

/** Serialize create+count on the owner row, across every serverless instance and create/duplicate path. */
export async function createClientOnceWithinCapacity(userId: string, data: ClientCreation, requestId?: string) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.emailVerified) throw new ServiceError("Verify your email before adding clients.", 403);
    const id = requestId ? clientCreationId(userId, requestId) : undefined;
    if (id) {
      const existing = await tx.client.findUnique({ where: { id } });
      if (existing) {
        if (existing.userId !== userId) throw new ServiceError("Could not recover this client. Please reload.", 409);
        return { client: existing, reused: true };
      }
    }
    const status = getSubscriptionStatus(user);
    if (status.isBlocked) throw new ServiceError("Your trial or paid access has ended. Visit Billing to continue.", 403);
    const count = await tx.client.count({ where: { userId } });
    if (status.clientLimit !== null && count >= status.clientLimit) {
      throw new ServiceError(`Your plan allows ${status.clientLimit} active clients. Delete an unused client or visit Billing. For more than 100 clients, contact hello@nextreport.net.`, 403);
    }
    const client = await tx.client.create({ data: { ...data, ...(id ? { id } : {}), userId } });
    await tx.user.update({ where: { id: userId }, data: { clientsCreatedCount: { increment: 1 } } });
    return { client, reused: false };
  });
}

export async function createClientWithinCapacity(userId: string, data: ClientCreation) {
  return (await createClientOnceWithinCapacity(userId, data)).client;
}
