import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({ refunds: vi.fn(), recent: vi.fn(), auth: vi.fn(), access: vi.fn(), payments: vi.fn(), count: vi.fn(), users: vi.fn(), checkouts: vi.fn(), alerts: vi.fn(), accounts: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/admin-access", () => ({ adminAccess: m.access }));
vi.mock("@/lib/prisma", () => ({ prisma: { billingRefund: { groupBy: m.refunds, findMany: m.recent }, billingPayment: { findMany: m.payments, count: m.count }, user: { findMany: m.users }, billingCheckout: { findMany: m.checkouts }, emailDelivery: { findMany: m.alerts } } }));
vi.mock("@/lib/email-delivery", () => ({ queueEmail: vi.fn(), deliverQueuedEmail: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw Error(`Redirect:${url}`); }, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../template-review-access", () => ({ TemplateReviewAccess: () => <p>Access required</p> }));
vi.mock("../admin-subscription-accounts", () => ({ AdminSubscriptionAccounts: m.accounts }));
import Page from "@/app/(dashboard)/admin/subscriptions/page";
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ user: { id: "owner", email: "nextreport.net@gmail.com" } });
  m.access.mockResolvedValue("allowed");
  m.accounts.mockResolvedValue(<section>Customer accounts</section>);
  m.count.mockResolvedValue(1);
  m.refunds.mockResolvedValue([]);
  m.recent.mockResolvedValue([]);
  m.payments.mockResolvedValue([{ id: "pay_a", userId: "buyer", checkoutId: "checkout_a", createdAt: new Date("2026-12-07T10:00:00Z"), paidThrough: new Date("2027-01-07T10:00:00Z") }]);
  m.users.mockImplementation((args: { where: { planId?: unknown } }) => args.where.planId ? Promise.resolve([{ email: "buyer@example.test", planId: "agency_plus" }, { email: "nextreport.net@gmail.com", planId: "agency_plus" }]) : Promise.resolve([{ id: "buyer", name: "Buyer", email: "buyer@example.test" }]));
  m.checkouts.mockResolvedValue([{ id: "checkout_a", planId: "starter", currency: "INR", amount: 39900, interval: "monthly" }]);
  m.alerts.mockResolvedValue([{ key: "admin-payment:pay_a", status: "ACCEPTED" }]);
});
it("blocks billing queries for non-admin and unverified accounts", async () => {
  for (const state of ["denied", "unverified"]) {
    m.access.mockResolvedValue(state);
    expect(renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }))).toContain("Access required");
  }
  expect(m.accounts).not.toHaveBeenCalled();
  expect(m.refunds).not.toHaveBeenCalled();
  expect(m.recent).not.toHaveBeenCalled();
  expect(m.payments).not.toHaveBeenCalled(); expect(m.users).not.toHaveBeenCalled(); expect(m.count).not.toHaveBeenCalled();
});
it("redirects signed-out visitors before querying billing data", async () => {
  m.auth.mockResolvedValue(null);
  await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow("Redirect:/admin/login");
  expect(m.count).not.toHaveBeenCalled();
});
it("shows historical purchased tier and amount alongside email state, without counting owner overrides as paid access", async () => {
  const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
  const table = html.slice(html.indexOf("<table"));
  expect(table).toContain("Freelancer"); expect(table).not.toContain("Agency Plus");
  expect(table).toContain("399.00"); expect(table).toContain("buyer@example.test");
  expect(table).toContain("Sent to email provider"); expect(table).toContain("pay_a");
  expect(html).not.toContain('text-3xl font-bold">2');
  expect(html).toContain("Refresh overview");
  expect(m.payments).toHaveBeenCalledWith(expect.objectContaining({ take: 25, skip: 0 }));
});
it("treats missing historical notifications as untracked rather than claiming delivery", async () => {
  m.alerts.mockResolvedValue([]);
  const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ page: "-10" }) }));
  expect(html).toContain("Not tracked (earlier payment)");
  expect(html).not.toContain("Sent to email provider");
});

it.each([[10000, "Partially refunded", "299.00"], [39900, "Fully refunded", "0.00"]] as const)(
  "shows %s minor units refunded alongside the original purchase",
  async (amount, label, net) => {
    m.refunds.mockResolvedValue([{ paymentId: "pay_a", _sum: { amount } }]);
    m.recent.mockResolvedValue([{ id: "rfnd_a", paymentId: "pay_a", amount, currency: "INR", recordedAt: new Date() }]);
    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("rfnd_a");
    expect(html).toContain("399.00");
    expect(html).toContain(label);
    expect(html).toContain("After refunds · ₹" + net);
  },
);
