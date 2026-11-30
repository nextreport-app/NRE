import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({
  access: vi.fn(),
  users: vi.fn(),
  tickets: vi.fn(),
  count: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  auth: async () => ({
    user: { id: "owner", email: "nextreport.in@gmail.com" },
  }),
}));
vi.mock("@/lib/admin-access", () => ({ adminAccess: m.access }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { count: m.count, findMany: m.users },
    report: { count: async () => 3 },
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
  m.users.mockResolvedValue([
    {
      email: "customer@example.test",
      name: "Customer",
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
  ]);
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
it("uses the earliest report across clients and totals all their retained reports", async () => {
  const html = renderToStaticMarkup(
    await Metrics({
      searchParams: Promise.resolve({ q: "customer", page: "2" }),
    }),
  );
  expect(html).toContain("1 Feb 2026");
  expect(html).toContain("professional");
  expect(html).toContain("Verified");
  expect(html).toContain("including staff and test accounts");
  expect(html).not.toContain("Prisma Studio");
  expect(m.users.mock.calls[0][0]).toMatchObject({
    skip: 50,
    take: 50,
    where: {
      OR: [
        { email: { contains: "customer", mode: "insensitive" } },
        { name: { contains: "customer", mode: "insensitive" } },
      ],
    },
  });
  expect(html).toContain(">3</td>");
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
