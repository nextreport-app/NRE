import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({
  access: vi.fn(),
  users: vi.fn(),
  tickets: vi.fn(),
  count: vi.fn(),
  payments: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  auth: async () => ({
    user: { id: "owner", email: "nextreport.net@gmail.com" },
  }),
}));
vi.mock("@/lib/admin-access", () => ({ adminAccess: m.access }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      count: m.count,
      findMany: m.users,
      aggregate: async () => ({ _sum: { totalCompletedReports: 37 } }),
    },
    billingPayment: { groupBy: m.payments },
    supportTicket: { count: async () => 52, findMany: m.tickets },
  },
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw Error("NOT_FOUND");
  },
  useRouter: () => ({ refresh: vi.fn() }),
}));
import Metrics from "@/app/(dashboard)/admin/metrics/page";
import Support from "@/app/(dashboard)/admin/support/page";
beforeEach(() => {
  vi.clearAllMocks();
  m.access.mockResolvedValue("allowed");
  m.count.mockResolvedValue(52);

  m.payments.mockResolvedValue([{ userId: "customer", _count: { _all: 2 } }]);
  const users = [
    {
      id: "customer",
      email: "customer@example.test",
      name: "Customer",
      trialEndsAt: new Date("2026-01-08T00:00:00Z"),
      paidThrough: new Date("2099-01-01T00:00:00Z"),
      subscribedAt: new Date("2026-01-09T00:00:00Z"),
      lastLoginAt: null,
      totalCompletedReports: 37,
      firstCompletedReportAt: new Date("2026-02-01T00:00:00Z"),
      firstReportDateEstimated: true,
      reportHistoryIncomplete: true,
      planId: "professional",
      emailVerified: new Date(),
      createdAt: new Date("2026-01-01T00:00:00Z"),
      clients: [
        {
          _count: { reports: 2 },
          reports: [{ createdAt: new Date("2026-11-01T00:00:00Z") }],
        },
        {
          _count: { reports: 1 },
          reports: [{ createdAt: new Date("2026-02-01T00:00:00Z") }],
        },
      ],
    },
  ];
  m.users.mockImplementation(async (args) =>
    args.where?.paidThrough
      ? [...users, { ...users[0], email: "nextreport.net@gmail.com" }]
      : users,
  );
  m.tickets.mockResolvedValue([
    {
      id: "ticket",
      name: "Customer",
      email: "customer@example.test",
      message: "Needs help",
      category: "Other",
      planId: "professional",
      status: "OPEN",
      createdAt: new Date(),
      updatedAt: new Date(),
      user: { email: "customer@example.test" },
      attachmentFileName: "data.csv",
      attachmentUrl: "private-path",
    },
  ]);
});
it("uses persistent totals for deleted reports and exposes paid account and login context", async () => {
  const html = renderToStaticMarkup(
    await Metrics({
      searchParams: Promise.resolve({ q: "customer", page: "2" }),
    }),
  );
  expect(html).toContain("1 Feb 2026");
  expect(html).toContain("Agency");
  expect(html).toContain("Verified");
  expect(html).toContain("including staff and test accounts");
  expect(html).not.toContain("Prisma Studio");
  expect(
    m.users.mock.calls.find(([args]) => args.select?.id)?.[0],
  ).toMatchObject({
    skip: 50,
    take: 50,
    where: {
      OR: [
        { email: { contains: "customer", mode: "insensitive" } },
        { name: { contains: "customer", mode: "insensitive" } },
      ],
    },
  });
  expect(html).toContain(">37</p>");
  expect(html).toContain("3 stored");
  expect(html).toContain("Estimated legacy date");
  expect(html).toContain("Not recorded yet");
  expect(html).toContain("Paid access active");
  expect(html).toContain("Recorded payments");
  expect(html).toContain(">2</td>");
  expect(html).toMatch(/Active paid accounts<\/dt><dd[^>]*>1<\/dd>/);
  expect(html).toContain("Earlier history incomplete");
});
it("offers ticket actions, private evidence downloads, email reply and filtering", async () => {
  const html = renderToStaticMarkup(
    await Support({
      searchParams: Promise.resolve({ status: "CLOSED", page: "2" }),
    }),
  );
  expect(html).toContain("Close ticket");
  expect(html).toContain("/api/admin/support/ticket/attachment");
  expect(html).toContain("mailto:customer@example.test");
  expect(html).not.toContain("private-path");
  expect(html).toContain("does not send a message");
  expect(m.tickets.mock.calls[0][0]).toMatchObject({
    where: { status: "CLOSED" },
    skip: 50,
    take: 50,
  });
});
it("denies private data reads when staff verification fails", async () => {
  m.access.mockResolvedValue("denied");
  await expect(Metrics({ searchParams: Promise.resolve({}) })).rejects.toThrow(
    "NOT_FOUND",
  );
  await expect(Support({ searchParams: Promise.resolve({}) })).rejects.toThrow(
    "NOT_FOUND",
  );
  expect(m.users).not.toHaveBeenCalled();
  expect(m.tickets).not.toHaveBeenCalled();
});
