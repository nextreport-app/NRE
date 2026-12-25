/** Explicit disposable localhost only. Razorpay is always mocked. */
import { createHmac, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/payments/webhook/route";
import { applyCapturedPayment } from "../billing-entitlements";
import { getSubscriptionStatus } from "../subscription";
import { prisma } from "../prisma";

vi.mock("server-only", () => ({}));
const provider = vi.hoisted(() => ({
  refunds: { fetch: vi.fn() }, payments: { fetch: vi.fn() }, orders: { fetch: vi.fn() },
}));
vi.mock("@/lib/razorpay", async original => ({
  ...await original<typeof import("../razorpay")>(), razorpayClient: () => provider,
}));
vi.mock("@/lib/admin-billing-alerts", () => ({ sendAdminPaymentAlert: vi.fn(), sendAdminPaymentReview: vi.fn() }));
vi.mock("@/lib/billing-user-emails", () => ({ sendSubscriptionConfirmedEmail: vi.fn() }));

const url = process.env.LAUNCH_TEST_DATABASE_URL;
const secret = randomUUID();
describe.skipIf(!url)("processed refund ledger", () => {
  let owner: string, order: string, payment: string, created = false;
  const refund = (id: string, amount = 100) => ({
    id, amount, payment_id: payment, currency: "USD", status: "processed",
  });
  function post(id: string, event = "refund.processed", signed = true) {
    const payload = { payment: { entity: { id: payment } }, refund: { entity: refund(id, 500) } };
    const body = JSON.stringify({ event, payload });
    return POST(new Request("http://localhost/api/payments/webhook", {
      method: "POST", body,
      headers: { "x-razorpay-signature": signed ? createHmac("sha256", secret).update(body).digest("hex") : "" },
    }));
  }

  beforeEach(async () => {
    if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname) || process.env.DATABASE_URL !== url)
      throw new Error("Disposable localhost database required.");
    vi.resetAllMocks();
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", secret);
    owner = randomUUID();
    order = "order_" + randomUUID();
    payment = "pay_" + randomUUID();
    await prisma.user.create({ data: { id: owner, email: owner + "@example.test" } });
    created = true;
    await prisma.billingCheckout.create({
      data: { id: order, userId: owner, kind: "order", currency: "USD", planId: "starter", amount: 500, interval: "monthly" },
    });
    provider.payments.fetch.mockResolvedValue({
      id: payment, order_id: order, status: "captured", currency: "USD", amount: 500, created_at: Math.floor(Date.now() / 1000),
    });
    provider.orders.fetch.mockResolvedValue({ amount: 500, currency: "USD", notes: { userId: owner, planId: "starter" } });
    provider.refunds.fetch.mockImplementation(async id => refund(id));
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    if (!created) return;
    created = false;
    await prisma.billingRefund.deleteMany({ where: { checkoutId: order } });
    await prisma.billingPayment.deleteMany({ where: { userId: owner } });
    await prisma.billingCheckout.deleteMany({ where: { userId: owner } });
    await prisma.user.delete({ where: { id: owner } });
  });

  const account = () => prisma.user.findUniqueOrThrow({ where: { id: owner } });

  it("removes access exactly at the cumulative full amount and keeps history and renewal intact", async () => {
    const { paidThrough } = await applyCapturedPayment(payment, order, owner);
    const renewal = "sub_" + owner;
    await prisma.user.update({ where: { id: owner }, data: { razorpaySubscriptionId: renewal } });
    expect((await post(randomUUID())).status).toBe(200);
    expect((await account()).paidThrough).toEqual(paidThrough);
    expect(getSubscriptionStatus(await account()).isSubscribed).toBe(true);
    const last = randomUUID();
    provider.refunds.fetch.mockImplementation(async ref => refund(ref, 400));
    const replies = await Promise.all([post(last), post(last)]);
    expect(replies.map(r => r.status)).toEqual([200, 200]);
    expect(await account()).toMatchObject({ paidThrough: null, razorpaySubscriptionId: renewal });
    expect(getSubscriptionStatus(await account()).isBlocked).toBe(true);
    expect((await applyCapturedPayment(payment, order, owner)).newlyApplied).toBe(false);
    expect((await account()).paidThrough).toBeNull();
    expect((await prisma.billingPayment.findUniqueOrThrow({ where: { id: payment } })).paidThrough).toEqual(paidThrough);
  });

  it.each(["valid", "partial", "full", "same expiry"])("restores only funded periods with a %s prior payment", async kind => {
    await applyCapturedPayment(payment, order, owner);
    const expiry = (await account()).paidThrough!;
    const priorEnd = kind === "same expiry" ? expiry : new Date(expiry.getTime() - 86400000);
    const prior = "previous_" + owner;
    await prisma.billingPayment.create({ data: { id: prior, checkoutId: order, userId: owner, paidThrough: priorEnd } });
    if (kind === "partial" || kind === "full") {
      await prisma.billingRefund.create({ data: {
        id: randomUUID(), checkoutId: order, paymentId: prior, amount: kind === "full" ? 500 : 499, currency: "USD",
      } });
    }
    provider.refunds.fetch.mockImplementation(async id => refund(id, 500));
    expect((await post(randomUUID())).status).toBe(200);
    expect((await account()).paidThrough).toEqual(kind === "full" ? null : priorEnd);
  });

  it("preserves a replacement plan with the same expiry", async () => {
    await applyCapturedPayment(payment, order, owner);
    const replacement = await prisma.user.update({ where: { id: owner }, data: { planId: "professional" } });
    provider.refunds.fetch.mockImplementation(async id => refund(id, 500));
    expect((await post(randomUUID())).status).toBe(200);
    expect(await account()).toMatchObject({ planId: "professional", paidThrough: replacement.paidThrough });
  });

  it("blocks access regardless of whether a full refund or capture wins the lock", async () => {
    provider.refunds.fetch.mockImplementation(async id => refund(id, 500));
    const [response, capture] = await Promise.all([post(randomUUID()),
      applyCapturedPayment(payment, order, owner).catch((err: Error) => err.message)]);
    expect(response.status).toBe(200);
    if (typeof capture === "string") expect(capture).toContain("refunded");
    expect((await account()).paidThrough).toBeNull();
  });

  it("deduplicates concurrent refunds, bounds partial totals and preserves later access", async () => {
    await applyCapturedPayment(payment, order, owner);
    const paidThrough = new Date(Date.now() + 86400000 * 65);
    await prisma.user.update({ where: { id: owner }, data: { paidThrough, razorpaySubscriptionId: "new_" + owner } });
    const id = randomUUID();
    const replies = await Promise.all(Array.from({ length: 5 }, () => post(id)));
    expect(replies.map(r => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(await prisma.billingRefund.findMany({ where: { paymentId: payment } }))
      .toEqual([expect.objectContaining({ id, amount: 100, paymentId: payment })]);
    provider.refunds.fetch.mockImplementation(async ref => refund(ref, 400));
    const attempts = await Promise.all([post(randomUUID()), post(randomUUID())]);
    expect(attempts.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.billingRefund.count({ where: { paymentId: payment } })).toBe(2);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: owner } }))
      .toMatchObject({ paidThrough, razorpaySubscriptionId: "new_" + owner });
  });

  it("prevents a full refund preceding capture from granting access", async () => {
    provider.refunds.fetch.mockImplementation(async id => refund(id, 500));
    expect((await post(randomUUID())).status).toBe(200);
    await expect(applyCapturedPayment(payment, order, owner)).rejects.toThrow("refunded");
    provider.payments.fetch.mockResolvedValue({ id: payment, order_id: order, status: "refunded" });
    expect((await post(randomUUID(), "payment.captured")).status).toBe(200);
    expect(await prisma.billingPayment.count({ where: { userId: owner } })).toBe(0);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: owner } })).paidThrough).toBeNull();
  });

  it("retries throttled lookups but acknowledges recorded refunds without another provider call", async () => {
    const id = randomUUID();
    provider.refunds.fetch.mockRejectedValueOnce({ statusCode: 429 });
    const throttled = await post(id);
    expect(throttled.status).toBe(503);
    expect(throttled.headers.get("Retry-After")).toBe("60");
    expect(await prisma.billingRefund.count({ where: { id } })).toBe(0);
    expect((await post(id)).status).toBe(200);
    provider.refunds.fetch.mockClear();
    expect((await post(id)).status).toBe(200);
    expect((await post(id, "refund.processed", false)).status).toBe(400);
    const original = payment;
    payment = "other";
    try {
      expect((await post(id)).status).toBe(409);
    } finally {
      payment = original;
    }
    expect(provider.refunds.fetch).not.toHaveBeenCalled();
  });

  it("accepts only signed and confirmed refunds in the checkout currency", async () => {
    const id = randomUUID();
    expect((await post(id, "refund.processed", false)).status).toBe(400);
    expect((await post(id, "refund.failed")).status).toBe(200);
    expect(provider.refunds.fetch).not.toHaveBeenCalled();
    provider.refunds.fetch.mockResolvedValueOnce({ ...refund(id), status: "pending" });
    expect((await post(id)).status).toBe(503);
    provider.refunds.fetch.mockResolvedValueOnce({ ...refund(id), currency: "INR" });
    expect((await post(id)).status).toBe(409);
    provider.refunds.fetch.mockResolvedValueOnce({ ...refund(id), payment_id: "unrelated" });
    expect((await post(id)).status).toBe(409);
    expect(await prisma.billingRefund.count({ where: { paymentId: payment } })).toBe(0);
  });
});
