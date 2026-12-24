import { beforeEach, afterEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  payment: vi.fn(),
  checkout: vi.fn(),
  user: vi.fn(),
  queue: vi.fn(),
  deliver: vi.fn(),
}));
vi.mock("../prisma", () => ({
  prisma: {
    billingPayment: { findUnique: m.payment },
    billingCheckout: { findUnique: m.checkout },
    user: { findUnique: m.user },
  },
}));
vi.mock("../email-delivery", () => ({
  queueEmail: m.queue,
  deliverQueuedEmail: m.deliver,
}));
import {
  sendAdminPaymentAlert,
  sendAdminPaymentReview,
  subscriptionAlertRecipients,
  adminPaymentEmail,
} from "../admin-billing-alerts";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SUBSCRIPTION_NOTIFY_EMAILS", "");
  m.payment.mockResolvedValue({
    id: "pay_a",
    checkoutId: "sub_a",
    userId: "buyer",
    paidThrough: new Date("2027-01-07T10:00:00Z"),
  });
  m.checkout.mockResolvedValue({
    id: "sub_a",
    userId: "buyer",
    planId: "agency_plus",
    amount: 169900,
    currency: "INR",
    interval: "monthly",
  });
  m.user.mockResolvedValue({ email: "buyer@example.test", name: "Buyer" });
  m.queue.mockResolvedValue("admin-payment:pay_a");
  m.deliver.mockResolvedValue({ accepted: true });
});
afterEach(() => vi.unstubAllEnvs());
it("distinguishes overlapping paid access from an inactive subscription", async () => {
  await sendAdminPaymentReview({ paymentId: "p", checkoutId: "<order>", status: "overlap", userId: "buyer" });
  const intent = m.queue.mock.calls[0][0];
  expect(intent.key).toBe("admin-payment-overlap:p");
  expect(intent.payload.text).toContain("Existing paid access was preserved");
  expect(intent.payload.text).not.toContain("Provider status");
  expect(intent.payload.html).toContain("&lt;order&gt;");
});
it("uses a stable, separate review key and avoids a receipt or entitlement claim", async () => {
  const review = { paymentId: "p", checkoutId: "<sub>", status: "halted", userId: "buyer" } as const;
  await sendAdminPaymentReview(review);
  await sendAdminPaymentReview({ ...review, status: "cancelled" });
  expect(m.queue.mock.calls.map(([intent]) => intent.key)).toEqual(["admin-payment-review:p", "admin-payment-review:p"]);
  const first = m.queue.mock.calls[0][0];
  expect(first).toMatchObject({ kind: "ADMIN_PAYMENT", userId: "buyer", payload: { to: subscriptionAlertRecipients() } });
  expect(first.payload.html).toContain("&lt;sub&gt;");
  expect(first.payload.text).toContain("No access was granted");
  expect(first.payload.text).not.toContain("Paid through");
  expect(m.deliver).toHaveBeenCalledWith(first.key);
});
it("defaults to the owner inbox and deduplicates configured recipients", () => {
  expect(subscriptionAlertRecipients()).toEqual(["nextreport.net@gmail.com"]);
  vi.stubEnv(
    "SUBSCRIPTION_NOTIFY_EMAILS",
    "Owner@Example.test, owner@example.test",
  );
  expect(subscriptionAlertRecipients()).toEqual(["owner@example.test"]);
});
it("queues recorded purchase details with the same key across callback/webhook replay", async () => {
  await sendAdminPaymentAlert("pay_a");
  await sendAdminPaymentAlert("pay_a");
  const first = m.queue.mock.calls[0][0],
    second = m.queue.mock.calls[1][0];
  expect(first).toEqual(second);
  expect(first).toMatchObject({
    key: "admin-payment:pay_a",
    kind: "ADMIN_PAYMENT",
    userId: "buyer",
    payload: { to: ["nextreport.net@gmail.com"] },
  });
  expect(first.payload.text).toContain("Agency Plus");
  expect(first.payload.text).toContain("1,699.00");
  expect(first.payload.text).toContain("monthly");
  expect(m.deliver).toHaveBeenCalledWith("admin-payment:pay_a");
});
it("does not alert for unrecorded or mismatched payments", async () => {
  m.payment.mockResolvedValueOnce(null);
  await sendAdminPaymentAlert("not-captured");
  expect(m.queue).not.toHaveBeenCalled();
  m.checkout.mockResolvedValueOnce({ userId: "someone-else" });
  await expect(sendAdminPaymentAlert("pay_a")).rejects.toThrow("checkout");
  expect(m.queue).not.toHaveBeenCalled();
});
it("allows webhook retry when queue persistence fails, but preserves a pending send for provider recovery", async () => {
  m.queue.mockRejectedValueOnce(Error("database unavailable"));
  await expect(sendAdminPaymentAlert("pay_a")).rejects.toThrow(
    "database unavailable",
  );
  expect(m.deliver).not.toHaveBeenCalled();
  m.deliver.mockResolvedValueOnce({
    accepted: false,
    error: "provider unavailable",
  });
  await expect(sendAdminPaymentAlert("pay_a")).resolves.toMatchObject({
    accepted: false,
  });
});
it("escapes customer text and labels annual amounts without presenting them as monthly revenue", () => {
  const email = adminPaymentEmail({
    email: "a@example.test",
    name: '<img src=x onerror="alert(1)">',
    planId: "professional",
    amount: 12000,
    currency: "USD",
    interval: "annual",
    paymentId: "p",
    paidThrough: new Date("2027-01-07T10:00:00Z"),
  });
  expect(email.html).not.toContain("<img");
  expect(email.html).toContain("&lt;img");
  expect(email.text).toContain("annual");
  expect(email.text).toContain("120.00");
  expect(email.text).toContain("first purchase or a renewal");
});
