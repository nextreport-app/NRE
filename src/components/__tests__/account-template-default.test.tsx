import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({ user: vi.fn() }));
vi.mock("@/lib/visitor-geo", () => ({ getVisitorCountryCode: async () => "IN" }));
vi.mock("@/lib/auth", () => ({
  auth: async () => ({ user: { id: "owner" } }),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: m.user } } }));
vi.mock("@/lib/client-capacity", () => ({
  getClientCapacityUsage: async () => ({ activeClientCount: 0 }),
}));
vi.mock("@/components/client-form", () => ({
  ClientForm: ({ initial }: { initial?: { template?: string } }) => (
    <div>Initial client template: {initial?.template}</div>
  ),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw Error("NOT_FOUND");
  },
}));
import NewClientPage from "@/app/(dashboard)/clients/new/page";
import { AccountReportTemplate } from "../account-report-template";
beforeEach(() => {
  m.user.mockResolvedValue({
    email: "owner@example.test",
    name: "Owner",
    planId: "professional",
    emailVerified: new Date(),
    paidThrough: new Date("2099-01-01"),
    trialEndsAt: new Date("2026-01-01"),
    defaultReportTemplate: "LIGHT",
  });
});
it("preselects the saved account default when adding a client, including the SEO entry", async () => {
  for (const params of [{}, { task: "search-console" }]) {
    const html = renderToStaticMarkup(
      await NewClientPage({ searchParams: Promise.resolve(params) }),
    );
    expect(html).toContain("Initial client template: LIGHT");
  }
  expect(m.user).toHaveBeenCalledWith(
    expect.objectContaining({
      select: expect.objectContaining({ defaultReportTemplate: true }),
    }),
  );
});
it("shows Dark as recommended and selected for a fresh account while allowing Light", () => {
  const html = renderToStaticMarkup(<AccountReportTemplate />);
  expect(html).toContain('checked="" value="DARK"');
  expect(html).toContain('value="LIGHT"');
  expect(html).toContain("Recommended");
  expect(html).toContain("default for new clients");
});
