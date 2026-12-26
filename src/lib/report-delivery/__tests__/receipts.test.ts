import { createHmac } from "node:crypto";
import { expect, it, vi, afterEach } from "vitest";
import { recipientSlot, reportOutcomes } from "../receipts";
import { POST } from "@/app/api/email/webhook/route";
const db = vi.hoisted(() => ({
  emailDelivery: { findMany: vi.fn() },
  $executeRaw: vi.fn(),
}));
vi.mock("../../prisma", () => ({ prisma: db }));
const payloadJson = JSON.stringify({
  to: ["first@example.test", "second@example.test"],
  cc: ["third@example.test"],
});
const secret = Buffer.from("test-only-delivery-webhook-signing-secret");
function request(
  type: string,
  opts: { unsigned?: boolean; mutate?: boolean; old?: boolean } = {},
) {
  const id = "evt_1",
    timestamp = String(Math.floor(Date.now() / 1000) - (opts.old ? 900 : 0));
  const body = JSON.stringify({
    type,
    created_at: new Date().toISOString(),
    data: { email_id: "provider", to: ["first@example.test"] },
  });
  const signature = createHmac("sha256", secret)
    .update([id, timestamp, body].join("."))
    .digest("base64");
  return new Request("https://nextreport.net/api/email/webhook", {
    method: "POST",
    headers: opts.unsigned
      ? {}
      : {
          "svix-id": id,
          "svix-timestamp": timestamp,
          "svix-signature": "v1," + signature,
        },
    body: opts.mutate ? body + " " : body,
  });
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it("authenticates the raw body with the provider SDK and handles acceptance races", async () => {
  vi.stubEnv("RESEND_API_KEY", "re_synthetic");
  vi.stubEnv("RESEND_WEBHOOK_SECRET", "");
  expect((await POST(request("email.delivered"))).status).toBe(503);
  vi.stubEnv("RESEND_WEBHOOK_SECRET", "whsec_" + secret.toString("base64"));
  for (const options of [{ unsigned: true }, { mutate: true }, { old: true }])
    expect((await POST(request("email.delivered", options))).status).toBe(401);
  expect((await POST(request("email.opened"))).status).toBe(204);
  expect(db.emailDelivery.findMany).not.toHaveBeenCalled();
  db.emailDelivery.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([
      {
        key: "key",
        kind: "REPORT_MANUAL",
        status: "ACCEPTED",
        archiveId: "archive",
        payloadJson,
      },
    ]);
  expect((await POST(request("email.delivered"))).status).toBe(503);
  expect((await POST(request("email.bounced"))).status).toBe(204);
  expect(db.$executeRaw).toHaveBeenCalledOnce();
  expect(db.$executeRaw.mock.calls[0].slice(1)).toEqual([
    "key",
    0,
    "Bounced",
    4,
    expect.any(Date),
  ]);
});
it("attributes only known recipients and never exposes a raw address or payload", () => {
  expect(recipientSlot(payloadJson, ["THIRD@example.test"])).toBe(2);
  expect(recipientSlot(payloadJson, ["other@example.test"])).toBeNull();
  expect(
    recipientSlot(payloadJson, ["first@example.test", "second@example.test"]),
  ).toBe(-1);
  const delivery = { payloadJson, acceptedAt: new Date(), receipts: [] };
  expect(reportOutcomes(delivery)[0].state).toBe("Accepted");
  const value = reportOutcomes({
    ...delivery,
    receipts: [
      { recipientSlot: 1, occurredAt: new Date(), state: "Delivered" },
    ],
  });
  expect(value[0].label).toBe("s•••@example.test");
  expect(JSON.stringify(value)).not.toContain("second@");
});
