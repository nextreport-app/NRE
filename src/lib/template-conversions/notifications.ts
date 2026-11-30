import type { Prisma } from "@/generated/prisma/client";
import { inboundNotifyRecipients } from "../inbound-notifications";
import { deliverQueuedEmail } from "../email-delivery";
import { buildTemplateSubmissionEmail } from "./email";
/** Queue both receipts in the same transaction that accepts the uploaded deck. */
export async function queueTemplateSubmission(
  tx: Prisma.TransactionClient,
  input: {
    id: string;
    userId: string;
    email: string;
    name: string;
    requirements: string;
    clientId: string | null;
    clientName?: string | null;
  },
) {
  const configured = process.env.TEMPLATE_NOTIFY_EMAILS?.split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const team = configured?.length
    ? configured
    : inboundNotifyRecipients("support");
  for (const audience of ["owner", "team"] as const) {
    const message = buildTemplateSubmissionEmail(input, audience);
    const key = `template-submission:${input.id}:${audience}`;
    await tx.emailDelivery.upsert({
      where: { key },
      create: {
        key,
        userId: input.userId,
        kind: audience === "owner" ? "TEMPLATE_RECEIPT" : "TEMPLATE_TEAM",
        payloadJson: JSON.stringify({
          to: audience === "owner" ? [input.email] : team,
          ...message,
          templateSource: input.id,
        }),
      },
      update: {},
    });
  }
}
export async function deliverTemplateSubmission(id: string) {
  const send = async (audience: string) => {
    try {
      return (await deliverQueuedEmail(`template-submission:${id}:${audience}`))
        .accepted;
    } catch {
      return false;
    }
  };
  const [receiptSent, teamNotified] = await Promise.all([
    send("owner"),
    send("team"),
  ]);
  return { receiptSent, teamNotified };
}
