import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import type { QueuedEmail } from "../email-delivery";
import { ensureArchiveRow } from "./service";
import { captureRoutineDelivery } from "../reporting-automation/service";
/** Add archive/routine metadata only to brand-new intents. Existing payloads stay byte-for-byte frozen. */
export async function queueArchivedScheduledEmail(input: {
  key: string;
  userId: string;
  reportId: string;
  digest: string;
  scheduleId: string;
  payload: (token: string) => QueuedEmail;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Report" WHERE id=${input.reportId} FOR UPDATE`;
    const existing = await tx.emailDelivery.findUnique({
      where: { key: input.key },
    });
    if (existing) {
      if (existing.userId !== input.userId)
        throw new ServiceError("Not found", 404);
      return;
    }
    const archive = await ensureArchiveRow(
        tx,
        input.reportId,
        input.userId,
        input.digest,
      ),
      routineDelivery = await captureRoutineDelivery(tx, input.scheduleId);
    await tx.emailDelivery.create({
      data: {
        key: input.key,
        kind: "SCHEDULE_CLIENT",
        userId: input.userId,
        archiveId: archive.id,
        payloadJson: JSON.stringify({
          ...input.payload(archive.publicToken),
          archiveToken: archive.publicToken,
          routineDelivery,
        }),
      },
    });
  });
}
