import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { activeArchiveByToken } from "@/lib/report-archives/service";
import { reportEmailCopy } from "@/lib/report-delivery/content";
import type { ShareWebsiteReportData } from "@/lib/nre/share-website-report";
import { ShareWebsiteReportView } from "@/components/share-website-report-view";
import { generateMetadata as browserMetadata } from "../[token]/page";
import { generateMetadata as savedMetadata } from "../a/[token]/page";

vi.mock("@/lib/prisma", () => ({ prisma: { report: { findUnique: vi.fn() } } }));
vi.mock("@/lib/report-archives/service", () => ({ activeArchiveByToken: vi.fn() }));

const base: ShareWebsiteReportData = {
  version: 1, kind: "website", propertyName: "Demo", accountName: "Example",
  dateRangeLabel: "October 2026", attributionNote: "Website totals",
  clientKind: "lead_gen", overviewMetrics: [], conversionMetrics: [], channels: [], topPages: [],
};
const params = Promise.resolve({ token: "sample" });

it.each(["nextreport", "agency", "hidden"] as const)(
  "honours the stored %s choice on current links, saved links and delivery",
  async mode => {
    const branded = mode === "nextreport";
    const data = { ...base, reportBranding: {
      mode, agencyName: mode === "agency" ? "Example Studio" : null,
      agencyLogoUrl: mode === "agency" ? "private-blob-reference" : null,
    } };
    const summaryJson = JSON.stringify(data);
    vi.mocked(prisma.report.findUnique).mockResolvedValue({ status: "COMPLETE", summaryJson } as never);
    vi.mocked(activeArchiveByToken).mockResolvedValue({ reportPlatform: "GA4", summaryJson } as never);

    for (const metadata of [await browserMetadata({ params }), await savedMetadata({ params })]) {
      expect(metadata.robots).toEqual({ index: false, follow: false });
      const raw = JSON.stringify(metadata);
      expect(raw).not.toContain("private-blob-reference");
      expect(raw.includes("Example Studio")).toBe(mode === "agency");
      const image = branded ? "/logo.png?v=balanced-v3" : "/report-icons/document.png";
      expect(metadata.openGraph).toMatchObject({ images: [{ url: image }] });
      expect(metadata.twitter).toMatchObject({ images: [image] });
      if (branded) {
        expect(metadata.icons).toBeUndefined();
        expect(raw).toContain("NextReport");
      } else {
        expect(metadata).toMatchObject({
          icons: { icon: { url: "/report-icons/document.svg" } },
          applicationName: null, authors: null, creator: null, publisher: null,
        });
        expect(raw).not.toMatch(/nextreport|favicon|balanced-v3/i);
      }
    }
    const html = renderToStaticMarkup(<ShareWebsiteReportView data={data} shareToken="a/sample" />);
    expect(html.includes('aria-label="NextReport"')).toBe(branded);
    expect(html.includes("/api/r/a/sample/agency-logo")).toBe(mode === "agency");
    expect(html).not.toContain("private-blob-reference");
    expect(html).toContain("/api/r/a/sample/download");
    const email = reportEmailCopy(
      { reportType: "MONTHLY", platform: "GA4", weekStart: null, weekEnd: null, summaryJson, shareToken: "a/sample" },
      { email: "owner@example.test", reportBrandingMode: branded ? "hidden" : "nextreport" }, "Example",
    );
    expect(email.html.includes("/brand/nextreport-wordmark.png?v=balanced-v3")).toBe(branded);
  },
);

it("leaves print pages free of the interactive report header", () => {
  const html = renderToStaticMarkup(<ShareWebsiteReportView data={base} shareToken="test" isPrint />);
  expect(html).not.toContain("nre-brand-wordmark");
  expect(html).not.toContain("/api/r/test/download");
});

it.each([null, "invalid JSON"])("respects hidden email branding when the report summary is %s", summaryJson => {
  const email = reportEmailCopy(
    { reportType: "MONTHLY", platform: "GA4", weekStart: null, weekEnd: null, summaryJson, shareToken: "a/sample" },
    { email: "owner@example.test", reportBrandingMode: "hidden" }, "Example",
  );
  expect(email.html).not.toContain("nextreport-wordmark");
  expect(email.html).not.toContain("using NextReport");
});

it("does not expose saved report details when the link has expired or is revoked", async () => {
  vi.mocked(activeArchiveByToken).mockResolvedValue(null);
  expect(await savedMetadata({ params })).toEqual({
    title: "Report not found", robots: { index: false, follow: false },
  });
});
