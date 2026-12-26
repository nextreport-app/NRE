import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { countReadings, summarize, type Counter } from "@/lib/rum/histograms";

const m = vi.hoisted(() => ({ access: vi.fn(), summary: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "staff" } }) }));
vi.mock("@/lib/admin-access", () => ({ adminAccess: m.access }));
vi.mock("@/lib/rum/store", () => ({ loadSummary: m.summary, receivingRelease: "12345678" }));
vi.mock("next/navigation", () => ({ notFound: () => { throw Error("NOT_FOUND"); } }));
import SiteSpeedPage from "@/app/(dashboard)/admin/performance/page";

it("restricts timings to verified admins before any query", async () => {
  m.summary.mockClear();
  for (const access of ["denied","unverified"]) {
    m.access.mockResolvedValue(access);
    await expect(SiteSpeedPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NOT_FOUND");
  }
  expect(m.summary).not.toHaveBeenCalled();
});

it("separates checks and live traffic and labels the small sample and date filters", async () => {
  m.access.mockResolvedValue("allowed");
  const now = Date.UTC(2026, 11, 26);
  const rows = new Map<string, Counter>();
  countReadings(rows, { page: "ga4", check: true, device: "mobile", readings: { ready: 188, LCP: 1500, CLS: 0, document: 29 } }, "12345678", now);
  m.summary.mockImplementation(filter => summarize([...rows.values()], filter, now));
  const render = async (q: Record<string, string>) => renderToStaticMarkup(await SiteSpeedPage({ searchParams: Promise.resolve(q) }));
  const html = await render({ area: "ga4", source: "checks", days: "14", release: "current" });
  for (const text of ["Test traffic", "Mobile", "Desktop", "200 ms", "1,500 ms", "30 ms", "Small sample", "2026-12-13", "12345678"]) {
    expect(html).toContain(text);
  }
  expect(html).not.toContain("Within target");
  expect(await render({ area: "ga4" })).toContain("No measurements yet");
  await render({ area: "toString", days: "-5", source: "unknown", release: "secret" });
  expect(m.summary).toHaveBeenLastCalledWith({ page: "pricing", check: false, days: 7, release: undefined });
});
