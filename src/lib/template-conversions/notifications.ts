import type { Prisma } from "@/generated/prisma/client";
import { inboundNotifyRecipients } from "../inbound-notifications";
import { deliverQueuedEmail } from "../email-delivery";
import { CONVERSION_ESTIMATE } from "./policy";
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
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
  },
) {
  const base = (process.env.NEXTAUTH_URL ?? "https://nextreport.in").replace(
    /\/$/,
    "",
  );
  const configured = process.env.TEMPLATE_NOTIFY_EMAILS?.split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const team = configured?.length
    ? configured
    : inboundNotifyRecipients("support");
  const context = `Template: ${input.name}\nRequest: ${input.id}\n${input.clientId ? "Client-specific template" : "Reusable across clients"}\nRequirements: ${input.requirements || "None supplied"}`;
  for (const audience of ["owner", "team"] as const) {
    const text =
      audience === "owner"
        ? `We received your PowerPoint for template conversion. Your uploaded file is attached.\n\n${context}\n\n${CONVERSION_ESTIMATE}\nWe’ll email you when your reviewed template is ready.\nTrack your request: ${base}/account#report-designs`
        : `New template conversion request from ${input.email}. The original uploaded PowerPoint is attached.\n\n${context}\n\nReview and confirm the requirements: ${base}/admin/templates`;
    const key = `template-submission:${input.id}:${audience}`;
    await tx.emailDelivery.upsert({
      where: { key },
      create: {
        key,
        userId: input.userId,
        kind: audience === "owner" ? "TEMPLATE_RECEIPT" : "TEMPLATE_TEAM",
        payloadJson: JSON.stringify({
          to: audience === "owner" ? [input.email] : team,
          subject:
            audience === "owner"
              ? "We received your report template"
              : "New report template for conversion",
          text,
          html: `<p>${escape(text).replace(/\n/g, "<br>")}</p>`,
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
