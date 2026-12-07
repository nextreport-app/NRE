import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({
  count: vi.fn(),
  users: vi.fn(),
  payments: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { count: m.count, findMany: m.users },
    billingPayment: { groupBy: m.payments },
  },
}));
import { AdminSubscriptionAccounts } from "../admin-subscription-accounts";
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-07T10:00:00Z"));
  vi.clearAllMocks();
  m.count.mockResolvedValue(2);
  m.payments.mockResolvedValue([]);
  const common = {
    createdAt: new Date("2026-12-05T10:00:00Z"),
    trialEndsAt: new Date("2026-12-12T10:00:00Z"),
    subscribedAt: null,
    paidThrough: null,
    razorpaySubscriptionId: null,
    emailVerified: null,
    lastLoginAt: null,
    totalCompletedReports: 0,
    trialReportsUsed: 2,
    _count: { clients: 1 },
  };
  m.users.mockResolvedValue([
    {
      ...common,
      id: "trial",
      email: "trial@example.test",
      name: "Trial User",
      planId: "trial",
    },
    {
      ...common,
      id: "paid",
      email: "paid@example.test",
      name: "Paid User",
      planId: "professional",
      subscribedAt: new Date("2026-12-06T10:00:00Z"),
      paidThrough: new Date("2027-01-06T10:00:00Z"),
    },
  ]);
});
afterEach(() => vi.useRealTimers());
it("identifies paid access without fabricating a captured payment and shows trial dates and usage", async () => {
  const html = renderToStaticMarkup(
    await AdminSubscriptionAccounts({ query: {} }),
  );
  expect(html).toContain("trial@example.test");
  expect(html).toContain("paid@example.test");
  expect(html).toContain("Agency");
  expect(html).toContain("Paid access");
  expect(html).toContain("No confirmed payment recorded");
  expect(html).toContain("5 Dec 2026");
  expect(html).toContain("12 Dec 2026");
  expect(html).toContain("2 / 10 trial reports used");
  expect(html).toContain("Last login: —");
  expect(m.users).toHaveBeenCalledWith(
    expect.objectContaining({
      take: 25,
      skip: 0,
      select: expect.objectContaining({
        email: true,
        createdAt: true,
        trialEndsAt: true,
      }),
    }),
  );
});
it("bounds account pagination and preserves search and payment pagination in account navigation", async () => {
  m.count.mockResolvedValue(60);
  const html = renderToStaticMarkup(
    await AdminSubscriptionAccounts({
      query: {
        accounts: "paid",
        q: "paid",
        plan: "professional",
        accountPage: "99999",
        page: "2",
      },
    }),
  );
  expect(m.users).toHaveBeenCalledWith(
    expect.objectContaining({ take: 25, skip: 50 }),
  );
  expect(html).toContain("Page 3 of 3");
  expect(html).toContain("q=paid");
  expect(html).toContain("page=2");
  expect(html).toContain("plan=professional");
});
