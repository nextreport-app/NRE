import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({ auth: vi.fn(), report: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: { report: { findUnique: m.report } },
}));
vi.mock("next/navigation", () => ({
  redirect: (href: string) => {
    throw Error("REDIRECT:" + href);
  },
  notFound: () => {
    throw Error("NOT_FOUND");
  },
}));
vi.mock("../share-report-view", () => ({
  ShareReportView: () => <section>Read-only report preview</section>,
}));
import Preview, { generateMetadata } from "@/app/(dashboard)/clients/[id]/reports/[reportId]/view/page";
const record = {
  id: "report",
  clientId: "one",
  client: {
    id: "one",
    userId: "owner",
    accountName: "Example",
    currency: "USD",
    timezone: "UTC",
  },
  status: "COMPLETE",
  requiresApproval: true,
  approvedAt: null,
  shareToken: "SECRET_PRIVATE_TOKEN",
  summaryJson: JSON.stringify({ version: 1, campaigns: [] }),
  filePath: "SECRET_STORAGE",
};
const props = {
  params: Promise.resolve({ id: "one", reportId: "report" }),
  searchParams: Promise.resolve({ back: "/reports?tab=scheduled&view=ready" }),
};
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.report.mockResolvedValue(record);
});
it("opens a private draft read-only with a return to its queue, without exposing a public token", async () => {
  const html = renderToStaticMarkup(await Preview(props));
  expect(html).toContain("Read-only report preview");
  expect(html).toContain("Private draft");
  expect(html).toContain('href="/reports?tab=scheduled&amp;view=ready"');
  expect(html).not.toContain("Edit browser report");
  expect(html).not.toContain("SECRET_PRIVATE_TOKEN");
  expect(html).not.toContain("SECRET_STORAGE");
});
it("checks both client membership and ownership", async () => {
  m.report.mockResolvedValue({ ...record, clientId: "other" });
  await expect(Preview(props)).rejects.toThrow("NOT_FOUND");
  m.report.mockResolvedValue({
    ...record,
    client: { ...record.client, userId: "someone-else" },
  });
  await expect(Preview(props)).rejects.toThrow("NOT_FOUND");
});
it("requires login before loading the report", async () => {
  m.auth.mockResolvedValue(null);
  await expect(Preview(props)).rejects.toThrow("REDIRECT:/login");
  expect(m.report).not.toHaveBeenCalled();
});

it("labels private previews by source without exposing the client or a cross-owner report", async () => {
  m.report.mockResolvedValue({ ...record, platform: "UNIFIED" });
  expect((await generateMetadata(props)).title).toBe("Unified monthly client report · Review draft");
  m.report.mockResolvedValue({ ...record, platform: "GA4", approvedAt: new Date() });
  expect((await generateMetadata(props)).title).toBe("Google Analytics 4 report · Preview");
  m.report.mockResolvedValue({ ...record, platform: "UNIFIED", clientId: "other" });
  expect((await generateMetadata(props)).title).toBe("Report preview");
});
