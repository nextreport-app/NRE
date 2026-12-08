import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { client: { findMany: m.findMany } },
}));
vi.mock("next/navigation", () => ({
  redirect: (href: string) => {
    throw Error(`REDIRECT:${href}`);
  },
  notFound: () => {
    throw Error("NOT_FOUND");
  },
}));
import { resolveReportWizardClient } from "../report-wizard-client-route";
beforeEach(() => {
  m.findMany.mockResolvedValue([
    { id: "client-id", accountName: "The Score Machine" },
  ]);
});
it("redirects old ID links to a readable wizard URL and retains report restore and automation parameters", async () => {
  await expect(
    resolveReportWizardClient("owner", "client-id", {
      resumeReport: "report-1",
      automate: "WEEKLY",
    }),
  ).rejects.toThrow(
    "REDIRECT:/clients/the-score-machine/reports/new?resumeReport=report-1&automate=WEEKLY",
  );
  expect(m.findMany).toHaveBeenCalledWith({
    where: { userId: "owner" },
    select: { id: true, accountName: true },
  });
});
it("resolves the slug to the internal client ID", async () => {
  await expect(
    resolveReportWizardClient("owner", "the-score-machine", {}),
  ).resolves.toBe("client-id");
});
it("cannot resolve another owner's client or slug", async () => {
  await expect(
    resolveReportWizardClient("owner", "someone-elses-client", {}),
  ).rejects.toThrow("NOT_FOUND");
});
it("keeps duplicate names unambiguous", async () => {
  m.findMany.mockResolvedValue([
    { id: "one", accountName: "Acme" },
    { id: "two", accountName: "Acme" },
  ]);
  await expect(
    resolveReportWizardClient("owner", "acme-two", {}),
  ).resolves.toBe("two");
  await expect(resolveReportWizardClient("owner", "acme", {})).rejects.toThrow(
    "NOT_FOUND",
  );
});
