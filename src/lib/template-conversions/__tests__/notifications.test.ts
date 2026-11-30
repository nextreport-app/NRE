import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ upsert: vi.fn(), deliver: vi.fn() }));
vi.mock("../../inbound-notifications", () => ({
  inboundNotifyRecipients: () => ["support@example.test"],
}));
vi.mock("../../email-delivery", () => ({ deliverQueuedEmail: m.deliver }));
import {
  queueTemplateSubmission,
  deliverTemplateSubmission,
} from "../notifications";
import type { Prisma } from "@/generated/prisma/client";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("TEMPLATE_NOTIFY_EMAILS", "");
  vi.stubEnv("NEXTAUTH_URL", "https://app.test");
  m.deliver.mockResolvedValue({ accepted: true });
});
it("queues an owner receipt and staff notification with private source references, not attachment bytes", async () => {
  vi.stubEnv("TEMPLATE_NOTIFY_EMAILS", "staff@example.test");
  const tx = {
    emailDelivery: { upsert: m.upsert },
  } as unknown as Prisma.TransactionClient;
  await queueTemplateSubmission(tx, {
    id: "request",
    userId: "owner",
    email: "owner@example.test",
    name: "<My deck>",
    requirements: "Keep charts",
    clientId: "client-a",
  });
  expect(m.upsert).toHaveBeenCalledTimes(2);
  const [owner, team] = m.upsert.mock.calls.map((call) => call[0].create);
  expect(owner.kind).toBe("TEMPLATE_RECEIPT");
  expect(team.kind).toBe("TEMPLATE_TEAM");
  const payload = JSON.parse(owner.payloadJson);
  expect(payload).toMatchObject({
    to: ["owner@example.test"],
    templateSource: "request",
  });
  expect(payload.text).toContain("3 business days");
  expect(payload.html).toContain("&lt;My deck&gt;");
  expect(payload.html).not.toContain("<My deck>");
  expect(JSON.parse(team.payloadJson).to).toEqual(["staff@example.test"]);
  expect(owner.key).not.toBe(team.key);
  expect(
    m.upsert.mock.calls.every(
      (call) => Object.keys(call[0].update).length === 0,
    ),
  ).toBe(true);
});
it("reports queued mail honestly if provider delivery is unavailable", async () => {
  m.deliver.mockResolvedValue({ accepted: false, error: "not configured" });
  expect(await deliverTemplateSubmission("request")).toEqual({
    receiptSent: false,
    teamNotified: false,
  });
  expect(m.deliver).toHaveBeenCalledWith("template-submission:request:owner");
});
it("does not turn a saved submission into an upload error if delivery throws", async () => {
  m.deliver.mockRejectedValue(Error("network"));
  expect(await deliverTemplateSubmission("request")).toEqual({
    receiptSent: false,
    teamNotified: false,
  });
});
