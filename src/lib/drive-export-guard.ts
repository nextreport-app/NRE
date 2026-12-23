import { createHash } from "node:crypto";
import { prisma } from "./prisma";
import { ServiceError } from "./service-error";

// Bound duplicate uploads and ambiguous retries beyond the provider's upload timeout.
export const DRIVE_EXPORT_GUARD_MS = 10 * 60_000;
export type DriveExportLease = { key: string; expiresAt: Date };

export async function reserveDriveExport(input: { userId: string; reportId: string; folderId: string; filePath: string; fileName: string | null }, now = new Date()): Promise<DriveExportLease> {
  const key = "drive-export:" + createHash("sha256").update(JSON.stringify([input.userId, input.reportId, input.folderId, input.filePath, input.fileName])).digest("hex");
  const expiresAt = new Date(now.getTime() + DRIVE_EXPORT_GUARD_MS);
  const rows = await prisma.$queryRaw<{ key: string }[]>`
    INSERT INTO "UsageBucket" ("key", "hits", "expiresAt") VALUES (${key}, 1, ${expiresAt})
    ON CONFLICT ("key") DO UPDATE SET "hits" = 1, "expiresAt" = EXCLUDED."expiresAt"
    WHERE "UsageBucket"."expiresAt" <= ${now}
    RETURNING "key"`;
  if (!rows.length) throw new ServiceError("This report is already being saved to that folder, or was exported recently. Check Google Drive before trying again.", 409);
  return { key, expiresAt };
}

/** Release only this reservation; a late failed request cannot remove a newer lease. */
export async function releaseDriveExport(lease: DriveExportLease): Promise<void> {
  await prisma.usageBucket.deleteMany({ where: { key: lease.key, expiresAt: lease.expiresAt } });
}
