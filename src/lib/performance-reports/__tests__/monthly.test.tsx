import { describe, it, expect, vi } from "vitest";
import JSZip from "jszip";
import { XMLValidator } from "fast-xml-parser";
import { renderToStaticMarkup } from "react-dom/server";
import { PerformanceReportView } from "@/components/performance-report-view";
import {
  buildPerformanceReport,
  defaultPerformanceSections,
  isPerformanceReport,
} from "../model";
import { renderPerformancePptx } from "../pptx";
import { website, search } from "./fixtures";
import { closedMonth, composeMonthly, monthlyRequest } from "../monthly";
import {
  monthlyOptions,
  monthlySnapshot,
  projectSource,
} from "../monthly-sources";
import { reportDeliverySummary } from "../../report-delivery-summary";
import { metaMonthlyShare } from "./monthly-fixture";

const db = vi.hoisted(() => ({
  client: { findFirst: vi.fn() },
  report: { findMany: vi.fn() },
}));
vi.mock("../../prisma", () => ({ prisma: db }));
const client = { accountName: "Example", timezone: "Asia/Kolkata", user: {} };
const range = closedMonth("2024-02", "Asia/Kolkata", new Date("2024-03-12"));
const google = buildPerformanceReport(
  { ...website, currentPeriod: range },
  "ga4",
  "Example",
  ["overview", "pages"],
);
const gsc = buildPerformanceReport(
  { ...search, currentPeriod: range },
  "search-console",
  "Example",
  ["queries", "overview"],
);
const fixture = {
  id: "1",
  platform: "GA4",
  reportType: "WEBSITE",
  summaryJson: JSON.stringify(google),
  displayName: "Owner only",
  fileName: "owner.pptx",
  filePath: "private-url",
  shareToken: "test-token",
  requiresApproval: false,
  approvedAt: null,
  createdAt: new Date("2024-03-09"),
  scheduleRun: null,
};
const second = {
  ...fixture,
  id: "2",
  platform: "SEARCH_CONSOLE",
  summaryJson: JSON.stringify(gsc),
};
const meta = {
  ...fixture,
  id: "3",
  platform: "META",
  reportType: "MONTHLY",
  summaryJson: JSON.stringify({
    version: 1,
    platform: "META",
    reportType: "MONTHLY",
    isPaused: false,
    campaigns: [{ campaignName: "Hidden campaign" }],
    mtdRow: {
      hasData: true,
      monthName: "February",
      spend: "₹264.82",
      impressions: "582",
      ctr: "3%",
      cpc: "₹5",
      resultColumns: [
        { label: "Leads", value: "11", costLabel: "CPL", cprValue: "₹24.07" },
      ],
    },
    periodRow: { hasData: false, spend: "WRONG_MONTH" },
  }),
};
const chosen = [meta, fixture, second].map(
  (r) => projectSource(r, range, client.timezone)!,
);
const request = monthlyRequest.parse({
  action: "monthly",
  month: "2024-02",
  versions: chosen.map((s) => s.version),
  reviewed: true,
  finding: "Search improved",
  recommendation: "Check traffic quality",
  nextStep: "Review with sales",
});
describe("private monthly report", () => {
  it("reads the selected month from the real saved Meta format, even without a comparison", () => {
    const share = metaMonthlyShare();
    expect(share.periodRow.hasData).toBe(false);
    const saved = (summary: unknown) =>
      projectSource({ ...meta, summaryJson: JSON.stringify(summary) }, range, client.timezone);
    const selected = saved(share);
    expect(selected?.metrics).toEqual(
      expect.arrayContaining([
        ["Spend", "$264.82"],
        ["Impressions", "1,056"],
        [expect.any(String), "11"],
        [expect.any(String), "$24.07"],
      ]),
    );
    const comparison = { ...share.mtdRow, spend: "$900" };
    expect(saved({ ...share, periodRow: comparison })?.metrics).toEqual(selected?.metrics);
    for (const row of [undefined, { ...share.mtdRow, hasData: false }, { ...share.mtdRow, monthName: "January" }]) {
      expect(saved({ ...share, mtdRow: row, periodRow: comparison })).toBeNull();
    }
  });
  it("uses the full local calendar month, including leap years", () => {
    expect(range).toEqual({ startIso: "2024-02-01", endIso: "2024-02-29" });
    expect(() =>
      closedMonth(
        "2024-02",
        "America/Los_Angeles",
        new Date("2024-03-01T01:00Z"),
      ),
    ).toThrow();
    expect(() => closedMonth("2024-13", "UTC")).toThrow();
    expect(closedMonth("2024-12", "UTC", new Date("2025-01-01")).endIso).toBe(
      "2024-12-31",
    );
  });
  it("rejects unapproved or modified draft inputs, missing overviews and inconsistent periods", () => {
    for (const row of [
      { ...meta, requiresApproval: true },
      {
        ...meta,
        requiresApproval: true,
        approvedAt: new Date(),
        scheduleRun: { status: "APPROVED", approvalDigest: "unrelated" },
      },
      { ...fixture, summaryJson: "{" },
      { ...fixture, platform: "SEARCH_CONSOLE" },
      { ...fixture, summaryJson: JSON.stringify({ ...google, sections: [] }) },
      {
        ...fixture,
        summaryJson: JSON.stringify({
          ...google,
          current: { ...range, endIso: "2024-02-27" },
        }),
      },
    ])
      expect(projectSource(row, range, "UTC")).toBeNull();
    expect(() =>
      composeMonthly(client, range, [chosen[0], chosen[0]], request),
    ).toThrow();
    expect(monthlyRequest.safeParse({ ...request, metrics: [] }).success).toBe(
      false,
    );
    expect(
      monthlyRequest.safeParse({ ...request, reviewed: false }).success,
    ).toBe(false);
    expect(
      monthlyRequest.safeParse({ ...request, versions: [chosen[0].version] })
        .success,
    ).toBe(false);
  });
  it("scopes saved versions, checks ownership before loading any report and recomputes before generation", async () => {
    db.client.findFirst.mockResolvedValueOnce(null).mockResolvedValue(client);
    await expect(
      monthlyOptions("other", "client", "2024-02"),
    ).rejects.toMatchObject({ status: 404 });
    expect(db.report.findMany).not.toHaveBeenCalled();
    db.report.findMany.mockImplementation(({ where }) =>
      [meta, fixture, second].filter((r) => r.platform === where.platform),
    );
    const preview = await monthlyOptions("owner", "client", request.month);
    const reviewed = {
      ...request,
      versions: preview.options.map((o) => o.version),
    };
    const saved = await monthlySnapshot("owner", "client", reviewed);
    expect(saved.data.sections[0].rows[0]).toEqual(["Spend", "₹264.82"]);
    expect(db.report.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          clientId: "client",
          client: { userId: "owner" },
          status: "COMPLETE",
          weekStart: { in: ["2024-02-01", "02/01/2024"] },
          weekEnd: { in: ["2024-02-29", "02/29/2024"] },
        }),
      }),
    );
    db.report.findMany.mockResolvedValueOnce([
      { ...meta, filePath: "changed" },
    ]);
    await expect(
      monthlySnapshot("owner", "client", reviewed),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("renders the reviewed client output and no raw query, campaign or private link in PowerPoint or HTML", async () => {
    const data = composeMonthly(client, range, chosen, request);
    expect(isPerformanceReport(data)).toBe(true);
    const html = renderToStaticMarkup(<PerformanceReportView data={data} />);
    const { buffer } = await renderPerformancePptx(data, "LIGHT");
    const zip = await JSZip.loadAsync(buffer);
    const slides = await Promise.all(
      zip.file(/^ppt\/slides\/slide\d+\.xml$/).map((f) => f.async("text")),
    );
    for (const slide of slides) expect(XMLValidator.validate(slide)).toBe(true);
    for (const output of [html, slides.join("")]) {
      for (const phrase of [
        "₹264.82",
        "₹24.07",
        "Search improved",
        "Review with sales",
        "Google Analytics 4",
        "Google Search Console",
        "Meta Ads",
        "Feb 29, 2024",
      ])
        expect(output).toContain(phrase);
      expect(output).not.toMatch(
        /test-token|private-url|Hidden campaign|Owner only|WRONG_MONTH|Compared with|product &lt;search/,
      );
    }
    const pair = composeMonthly(client, range, chosen.slice(1), request);
    expect(pair.summary).toContain("Meta Ads is excluded");
    expect(
      reportDeliverySummary({
        ...meta,
        platform: "UNIFIED",
        weekStart: "02/01/2024",
        weekEnd: "02/29/2024",
        summaryJson: JSON.stringify(data),
      }).reportType,
    ).toContain("Unified");
  });
  it("paginates supporting evidence without clipping text or publishing private follow-ups", async () => {
    const note = {
      title: "Observation",
      start: "2024-02-01",
      end: "2024-02-12",
      zone: "UTC",
      checkedAt: "2024-02-14T00:00:00Z",
      rows: [
        ["Paid traffic ".repeat(25) + "end of observation", "Evidence"] as [
          string,
          string,
        ],
      ],
      recommendation: "Review plan ".repeat(10) + "keep this last phrase",
    };
    const data = composeMonthly(client, range, chosen, request, [
      { id: "private-id", dueDate: "2028-05-19", stale: false, note },
    ]);
    const { buffer } = await renderPerformancePptx(data, "DARK");
    const zip = await JSZip.loadAsync(buffer);
    const xml = (
      await Promise.all(
        zip.file(/^ppt\/slides\/slide\d+\.xml$/).map((f) => f.async("text")),
      )
    ).join("");
    for (const content of [
      xml,
      renderToStaticMarkup(<PerformanceReportView data={data} />),
    ]) {
      expect(content).toContain("end of observation");
      expect(content).toContain("keep this last phrase");
      expect(content).not.toMatch(/private-id|2028-05-19/);
    }
  });
  it("keeps GA4 page titles opt in and independent from landing page sessions", () => {
    const data = buildPerformanceReport(
      { ...website, pageTitles: [{ name: "News", screenPageViews: 31 }] },
      "ga4",
      "Client",
      ["overview", "pageTitles"],
    );
    expect(defaultPerformanceSections(data)).toEqual(["overview"]);
    expect(data.sections[1].rows).toEqual([["News", "31"]]);
  });
});
