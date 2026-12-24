import { beforeEach, afterEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  apply: vi.fn(),
  alert: vi.fn(),
  review: vi.fn(),
  confirmation: vi.fn(),
  fetchPayment: vi.fn(),
  checkout: vi.fn(),
  user: vi.fn(),
  verify: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/usage-rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/billing-entitlements", () => ({
  applyCapturedPayment: m.apply,
}));
vi.mock("@/lib/admin-billing-alerts", () => ({
  sendAdminPaymentAlert: m.alert,
  sendAdminPaymentReview: m.review,
}));
vi.mock("@/lib/billing-user-emails", () => ({
  sendSubscriptionConfirmedEmail: m.confirmation,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    billingCheckout: { findUnique: m.checkout },
    user: { findUnique: m.user },
  },
}));
vi.mock("@/lib/razorpay", () => ({
  isPlanId: (p: string) => p === "starter",
  verifyPaymentSignature: m.verify,
  verifySubscriptionPaymentSignature: m.verify,
  verifyWebhookSignature: m.verify,
  razorpayClient: () => ({ payments: { fetch: m.fetchPayment } }),
}));
import { POST as webhook } from "../payments/webhook/route";
import { POST as verify } from "../payments/verify/route";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "test");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test");
  m.auth.mockResolvedValue({
    user: { id: "buyer", email: "buyer@example.test" },
  });
  m.verify.mockReturnValue(true);
  m.apply.mockResolvedValue({ newlyApplied: false, planId: "starter" });
  m.alert.mockResolvedValue({ accepted: true });
  m.review.mockResolvedValue({ accepted: true });
  m.confirmation.mockResolvedValue({ accepted: true });
  m.fetchPayment.mockResolvedValue({ order_id: "order" });
  m.checkout.mockResolvedValue({ userId: "buyer" });
});
afterEach(() => vi.unstubAllEnvs());
const event = (name: string) =>
  new Request("https://nextreport.test/api/payments/webhook", {
    method: "POST",
    headers: { "x-razorpay-signature": "signature" },
    body: JSON.stringify({
      event: name,
      payload: { payment: { entity: { id: "pay" } } },
    }),
  });
const verification = () =>
  new Request("https://nextreport.test/api/payments/verify", {
    method: "POST",
    body: JSON.stringify({
      planId: "starter",
      razorpay_payment_id: "pay",
      razorpay_order_id: "order",
      razorpay_signature: "signature",
    }),
  });
it("recovers the alert for an already applied webhook payment without granting access again", async () => {
  expect((await webhook(event("payment.captured"))).status).toBe(200);
  expect(m.alert).toHaveBeenCalledWith("pay");
  expect(m.confirmation).not.toHaveBeenCalled();
});
it.each(["cancelled", "completed", "halted", "overlap"])("routes an unrecorded %s capture to review only", async (status) => {
  const review = { paymentId: "pay", checkoutId: "sub", userId: "buyer", status };
  m.apply.mockResolvedValue({ newlyApplied: false, review });
  const callback = await verify(verification());
  expect(callback.status).toBe(409);
  expect((await callback.json()).error).toMatch(/before paying again/);
  for (const name of ["subscription.charged", "payment.captured"]) {
    const result = await webhook(event(name));
    expect(result.status).toBe(status === "halted" ? 409 : 200);
  }
  expect(m.review).toHaveBeenCalledTimes(3);
  expect(m.review).toHaveBeenCalledWith(review);
  expect(m.alert).not.toHaveBeenCalled();
  expect(m.confirmation).not.toHaveBeenCalled();
});
it("does not acknowledge a new terminal capture if the review cannot be persisted", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    m.apply.mockResolvedValue({ newlyApplied: false, review: { status: "completed" } });
    m.review.mockRejectedValueOnce(Error("queue unavailable"));
    expect((await webhook(event("subscription.charged"))).status).toBe(500);
    expect((await webhook(event("subscription.charged"))).status).toBe(200);
    expect(m.alert).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});
it("also recovers the alert through browser verification replay", async () => {
  expect((await verify(verification())).status).toBe(200);
  expect(m.alert).toHaveBeenCalledWith("pay");
  expect(m.apply).toHaveBeenCalledWith("pay", "order", "buyer");
});
it("never sends on an activation event or an invalid signature", async () => {
  expect((await webhook(event("subscription.activated"))).status).toBe(200);
  m.verify.mockReturnValue(false);
  expect((await webhook(event("payment.captured"))).status).toBe(400);
  expect((await verify(verification())).status).toBe(400);
  expect(m.alert).not.toHaveBeenCalled();
  expect(m.apply).not.toHaveBeenCalled();
});
it("returns a retryable failure when the notification cannot be queued after payment verification", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  m.alert.mockRejectedValueOnce(Error("database unavailable"));
  expect((await webhook(event("payment.captured"))).status).toBe(500);
  expect((await webhook(event("payment.captured"))).status).toBe(200);
  log.mockRestore();
});

it("does not fail browser checkout when the owner email queue is unavailable", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  m.alert.mockRejectedValueOnce(Error("database unavailable"));
  expect((await verify(verification())).status).toBe(200);
  expect(m.apply).toHaveBeenCalledTimes(1);
  log.mockRestore();
});
