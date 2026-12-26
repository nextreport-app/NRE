import { z } from "zod";
import { prisma } from "../prisma";

const outcomes = {
  "email.delivery_delayed": ["Delayed", 1],
  "email.delivered": ["Delivered", 2],
  "email.failed": ["Failed", 3],
  "email.bounced": ["Bounced", 4],
  "email.suppressed": ["Suppressed", 5],
  "email.complained": ["Complaint", 6],
} as const;
export const receiptSchema = z.object({
  type: z.enum(
    Object.keys(outcomes) as [
      keyof typeof outcomes,
      ...(keyof typeof outcomes)[],
    ],
  ),
  created_at: z.string().datetime({ offset: true }),
  data: z.object({
    email_id: z.string().min(1).max(128),
    to: z.array(z.string().trim().min(1).max(320)).min(1).max(50),
  }),
});
type Receipt = z.infer<typeof receiptSchema>;
function addresses(payloadJson: string): string[] {
  try {
    const p = JSON.parse(payloadJson);
    return [
      ...new Set(
        [p.to, p.cc, p.bcc]
          .flat()
          .filter((a) => typeof a === "string" && a.includes("@"))
          .map((a) => a.trim().toLowerCase()),
      ),
    ];
  } catch {
    return [];
  }
}
export function recipientSlot(payload: string, to: string[]) {
  const known = addresses(payload);
  const slots = [
    ...new Set(
      to.map((address) => known.indexOf(address.trim().toLowerCase())),
    ),
  ];
  if (!slots.length || slots.includes(-1)) return null;
  // A provider event for an entire message cannot prove which recipient bounced.
  return slots.length === 1 ? slots[0] : -1;
}
export async function applyReceipt(receipt: Receipt) {
  const deliveries = await prisma.emailDelivery.findMany({
    where: { providerId: receipt.data.email_id },
    select: {
      key: true,
      archiveId: true,
      kind: true,
      status: true,
      payloadJson: true,
    },
    take: 2,
  });
  if (deliveries.length !== 1) return "unmatched";
  const delivery = deliveries[0];
  if (
    !delivery.archiveId ||
    delivery.status !== "ACCEPTED" ||
    !["REPORT_MANUAL", "SCHEDULE_CLIENT"].includes(delivery.kind)
  )
    return "ignored";
  const slot = recipientSlot(delivery.payloadJson, receipt.data.to);
  if (slot === null) return "ignored";
  const [state, rank] = outcomes[receipt.type],
    at = new Date(receipt.created_at);
  // The database orders concurrent, repeated or out-of-order events. Delivery
  // never erases a bounce, suppression or complaint. No new send is enqueued.
  await prisma.$executeRaw`
    INSERT INTO "ReportDeliveryReceipt" ("deliveryKey","recipientSlot","state","precedence","occurredAt")
      VALUES (${delivery.key},${slot},${state},${rank},${at})
    ON CONFLICT ("deliveryKey","recipientSlot") DO UPDATE
      SET "state"=EXCLUDED."state", "precedence"=EXCLUDED."precedence", "occurredAt"=EXCLUDED."occurredAt"
      WHERE (EXCLUDED."precedence",EXCLUDED."occurredAt") >
            ("ReportDeliveryReceipt"."precedence","ReportDeliveryReceipt"."occurredAt")`;
  return "matched";
}
type SavedOutcome = { state: string; recipientSlot: number; occurredAt: Date };
export function reportOutcomes(delivery: {
  payloadJson: string;
  acceptedAt: Date | null;
  receipts: SavedOutcome[];
}) {
  const known = addresses(delivery.payloadJson);
  const results = delivery.receipts.map((r) => {
    const address = known[r.recipientSlot];
    const label = address
      ? address.slice(0, 1) + "•••@" + address.split("@").pop()
      : "Group message";
    return { label, state: r.state, at: r.occurredAt };
  });
  if (!results.length && delivery.acceptedAt)
    return [
      { label: "Email provider", state: "Accepted", at: delivery.acceptedAt },
    ];
  return results;
}
