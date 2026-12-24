import { beforeEach, it, expect, vi } from "vitest";
import { ServiceError } from "@/lib/service-error";
import { buildPerformanceReport } from "@/lib/performance-reports/model";
import { search, website } from "@/lib/performance-reports/__tests__/fixtures";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  guard: vi.fn(),
  throttle: vi.fn(),
  snapshot: vi.fn(),
  create: vi.fn(),
  fail: vi.fn(),
  complete: vi.fn(),
  render: vi.fn(),
  save: vi.fn(),
  client: vi.fn(),
  report: vi.fn(),
  resolve: vi.fn(),
  update: vi.fn(),
  transaction: vi.fn(),
  queue: vi.fn(),
}));
vi.mock("@/lib/blob-deletion-outbox", () => ({ queueBlobDeletions: m.queue }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/subscription-guard", () => ({
  requireActiveSubscription: m.guard,
}));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceWizardLimits: m.throttle }));
vi.mock("@/lib/performance-reports/snapshot", () => ({
  performanceReportSnapshot: m.snapshot,
}));
vi.mock("@/lib/performance-reports/pptx", () => ({
  renderPerformancePptx: m.render,
}));
vi.mock("@/lib/report-capacity", () => ({
  createReportWithinCapacity: m.create,
  failReportGeneration: m.fail,
}));
vi.mock("@/lib/report-generation-events", () => ({
  completeReportGeneration: m.complete,
}));
vi.mock("@/lib/storage", () => ({ saveReportFile: m.save }));
vi.mock("@/lib/client-provider-connections", () => ({
  resolveClientUser: m.resolve,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    client: { findFirst: m.client },
    report: { findFirst: m.report },
    $transaction: m.transaction,
  },
}));
import { GET, POST } from "../clients/[id]/performance-report/route";
const body = {
  source: "ga4",
  start: "2026-12-01",
  end: "2026-12-07",
  checkedAt: website.checkedAt,
  sections: ["overview", "trend"],
};
const params = { params: Promise.resolve({ id: "client" }) };
const request = (value: unknown = body) =>
  new Request("https://nextreport.net/api/clients/client/performance-report", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.transaction.mockImplementation(async (fn) =>
    fn({ report: { updateMany: m.update } }),
  );
  m.update.mockResolvedValue({ count: 1 });
  m.queue.mockResolvedValue(undefined);
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.guard.mockResolvedValue(null);
  m.throttle.mockResolvedValue(null);
  m.snapshot.mockResolvedValue({
    client: { id: "client", accountName: "Client", template: "LIGHT" },
    data: buildPerformanceReport(website, "ga4", "Client", [
      "overview",
      "trend",
    ]),
  });
  m.create.mockResolvedValue({ id: "report", shareToken: "token" });
  m.fail.mockResolvedValue(undefined);
  m.render.mockResolvedValue({ buffer: Buffer.from("pptx"), slideCount: 7 });
  m.save.mockResolvedValue("private/path");
  m.client.mockResolvedValue({
    id: "client",
    user: {},
    lastDriveFolderId: null,
    lastDriveFolderName: null,
  });
  m.resolve.mockResolvedValue({ googleRefreshToken: null });
});
it("requires authentication before generation or preview", async () => {
  m.auth.mockResolvedValue(null);
  expect((await POST(request(), params)).status).toBe(401);
  expect(
    (await GET(new Request("https://nextreport.net/api"), params)).status,
  ).toBe(401);
  expect(m.snapshot).not.toHaveBeenCalled();
});
it("respects subscription and capacity without saving files", async () => {
  m.guard.mockResolvedValue(new Response("Blocked", { status: 403 }));
  expect((await POST(request(), params)).status).toBe(403);
  expect(m.create).not.toHaveBeenCalled();
});
it("rejects cross-origin generation", async () => {
  const r = request();
  r.headers.set("origin", "https://other.test");
  expect((await POST(r, params)).status).toBe(403);
  expect(m.create).not.toHaveBeenCalled();
});
it("rejects missing sections or malformed source without reading snapshots", async () => {
  expect((await POST(request({ ...body, sections: [] }), params)).status).toBe(
    400,
  );
  expect(
    (await POST(request({ ...body, source: "meta" }), params)).status,
  ).toBe(400);
  expect(m.snapshot).not.toHaveBeenCalled();
});
it("creates a standard retained report from validated source data and exact dates", async () => {
  const r = await POST(request(), params),
    result = await r.json();
  expect(r.status).toBe(200);
  expect(result.downloadUrl).toBe("/api/reports/report/download");
  expect(m.create).toHaveBeenCalledWith(
    "owner",
    expect.objectContaining({
      data: expect.objectContaining({
        clientId: "client",
        reportType: "WEBSITE",
        platform: "GA4",
        weekStart: "12/01/2026",
        weekEnd: "12/07/2026",
      }),
    }),
  );
  expect(m.complete).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        status: "COMPLETE",
        filePath: "private/path",
        summaryJson: expect.stringContaining('"kind":"performance"'),
      }),
    }),
  );
  expect(m.fail).not.toHaveBeenCalled();
});
it("rejects replaced snapshots without reserving a generation", async () => {
  m.snapshot.mockRejectedValue(new ServiceError("Data changed", 409));
  expect((await POST(request(), params)).status).toBe(409);
  expect(m.create).not.toHaveBeenCalled();
});
it("marks failed renders through the existing refund path", async () => {
  m.render.mockRejectedValue(new Error("broken"));
  expect((await POST(request(), params)).status).toBe(500);
  expect(m.fail).toHaveBeenCalledWith("report", expect.any(String));
  expect(m.complete).not.toHaveBeenCalled();
});
it("does not expose an unowned preview", async () => {
  m.client.mockResolvedValue(null);
  expect(
    (
      await GET(
        new Request("https://nextreport.net/api?reportId=secret"),
        params,
      )
    ).status,
  ).toBe(404);
  expect(m.report).not.toHaveBeenCalled();
});
it("resumes a completed report without reading or refreshing source snapshots", async () => {
  m.report.mockResolvedValue({
    id: "report",
    shareToken: "token",
    slidesUrl: null,
    summaryJson: JSON.stringify(
      buildPerformanceReport(website, "ga4", "Client", ["overview"]),
    ),
  });
  const r = await GET(
    new Request("https://nextreport.net/api?reportId=report"),
    params,
  );
  expect(r.status).toBe(200);
  expect(m.report).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        id: "report",
        clientId: "client",
        status: "COMPLETE",
        requiresApproval: false,
      },
    }),
  );
  expect(m.snapshot).not.toHaveBeenCalled();
});

it("registers Search Console exports as search reports in the website report family", async () => {
  m.snapshot.mockResolvedValue({
    client: { id: "client", accountName: "Client", template: "LIGHT" },
    data: buildPerformanceReport(search, "search-console", "Client", [
      "overview",
    ]),
  });
  const response = await POST(
    request({ ...body, source: "search-console" }),
    params,
  );
  expect(response.status).toBe(200);
  expect(m.create).toHaveBeenCalledWith(
    "owner",
    expect.objectContaining({
      data: expect.objectContaining({
        reportType: "WEBSITE",
        platform: "SEARCH_CONSOLE",
        displayName: expect.stringContaining("Search Performance"),
      }),
    }),
  );
});

it("requires explicit consent before an older open tab can include search queries", async () => {
  const response = await POST(
    request({ ...body, source: "search-console", sections: ["overview", "queries"] }),
    params,
  );
  expect(response.status).toBe(400);
  expect((await response.json()).error).toContain("search queries");
  expect(m.snapshot).not.toHaveBeenCalled();
  expect(m.create).not.toHaveBeenCalled();
});

it("includes explicitly selected queries in the same document used for the PPTX and browser link", async () => {
  const data = buildPerformanceReport(search, "search-console", "Client", ["queries"]);
  m.snapshot.mockResolvedValue({
    client: { id: "client", accountName: "Client", template: "LIGHT" },
    data,
  });
  const response = await POST(
    request({ ...body, source: "search-console", sections: ["queries"], confirmQuerySharing: true }),
    params,
  );
  expect(response.status).toBe(200);
  expect(m.snapshot).toHaveBeenCalledWith("owner", "client", expect.objectContaining({ sections: ["queries"] }));
  expect(m.render).toHaveBeenCalledWith(data, "LIGHT");
  expect(JSON.parse(m.complete.mock.calls[0][0].data.summaryJson)).toEqual(data);
});

it("refreshes an existing deck from frozen data without another generation credit or source fetch", async () => {
  const original = buildPerformanceReport(website, "ga4", "Client", [
    "overview",
    "trend",
  ]);
  m.report.mockResolvedValue({
    id: "report",
    shareToken: "same-token",
    summaryJson: JSON.stringify(original),
    filePath: "old/file",
    client: { template: "LIGHT" },
  });
  const response = await POST(
    request({ action: "refreshDesign", reportId: "report" }),
    params,
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    shareToken: "same-token",
    designVersion: 5,
    slidesUrl: null,
  });
  expect(m.create).not.toHaveBeenCalled();
  expect(m.snapshot).not.toHaveBeenCalled();
  expect(m.complete).not.toHaveBeenCalled();
  const update = m.update.mock.calls[0][0];
  expect(update.where).toMatchObject({
    id: "report",
    clientId: "client",
    client: { userId: "owner" },
    summaryJson: JSON.stringify(original),
  });
  const refreshed = JSON.parse(update.data.summaryJson);
  expect({ ...refreshed, designVersion: undefined }).toEqual({
    ...original,
    designVersion: undefined,
  });
  expect(m.queue).toHaveBeenCalledWith(expect.anything(), ["old/file"]);
});
it("keeps the original export when a concurrent report edit wins", async () => {
  m.report.mockResolvedValue({
    id: "report",
    shareToken: "same-token",
    summaryJson: JSON.stringify(
      buildPerformanceReport(website, "ga4", "Client", ["overview"]),
    ),
    filePath: "old/file",
    client: { template: "LIGHT" },
  });
  m.update.mockResolvedValue({ count: 0 });
  expect(
    (
      await POST(
        request({ action: "refreshDesign", reportId: "report" }),
        params,
      )
    ).status,
  ).toBe(409);
  expect(m.queue).toHaveBeenCalledWith(expect.anything(), ["private/path"]);
  expect(m.fail).not.toHaveBeenCalled();
});
it("does not refresh a missing or private report", async () => {
  m.report.mockResolvedValue(null);
  expect(
    (
      await POST(
        request({ action: "refreshDesign", reportId: "other" }),
        params,
      )
    ).status,
  ).toBe(404);
  expect(m.render).not.toHaveBeenCalled();
});
