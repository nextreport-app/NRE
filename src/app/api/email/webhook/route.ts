import { getResendClient } from "@/lib/email";
import { applyReceipt, receiptSchema } from "@/lib/report-delivery/receipts";

const respond = (status: number) => new Response(null, { status });
export async function POST(req: Request) {
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
  if (!webhookSecret || !process.env.RESEND_API_KEY) return respond(503);
  const id = req.headers.get("svix-id"),
    timestamp = req.headers.get("svix-timestamp"),
    signature = req.headers.get("svix-signature");
  if (!id || !timestamp || !signature) return respond(401);
  if (Number(req.headers.get("content-length")) > 131072) return respond(413);
  const payload = await req.text();
  if (payload.length > 131072) return respond(413);
  let event: unknown;
  try {
    event = getResendClient().webhooks.verify({
      payload,
      headers: { id, timestamp, signature },
      webhookSecret,
    });
  } catch {
    return respond(401);
  }
  const parsed = receiptSchema.safeParse(event);
  if (!parsed.success) return respond(204);
  try {
    const result = await applyReceipt(parsed.data);
    // A receipt can beat the transaction that records Resend's message ID.
    if (
      result === "unmatched" &&
      Date.now() - Date.parse(parsed.data.created_at) < 120000
    )
      return respond(503);
    return respond(204);
  } catch {
    return respond(503);
  }
}
