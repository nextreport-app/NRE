vi.mock("@/lib/usage-rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue(null),
}));
import { beforeEach, describe, it, expect, vi } from "vitest";
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    client: { findUnique: vi.fn() },
    reportSchedule: { findMany: vi.fn(), findFirst: vi.fn() },
    scheduledReportRun: { findFirst: vi.fn() },
  },
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: vi.fn(),
}));
vi.mock("@/lib/report-schedules/service", () => ({
  saveReportSchedule: vi.fn(),
  saveAutomationSchedule: vi.fn(),
  saveWizardSchedule: vi.fn(),
  createManualDraft: vi.fn(),
  processScheduledRun: vi.fn(),
  approveScheduledDraft: vi.fn(),
  sendApprovedDraft: vi.fn(),
  skipScheduledDraft: vi.fn(),
}));
vi.mock("@/lib/report-schedules/health", () => ({
  schedulerHealth: vi
    .fn()
    .mockResolvedValue({ healthy: false, configured: false }),
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { after } from "next/server";
import * as service from "@/lib/report-schedules/service";
import { GET, POST } from "../clients/[id]/report-schedules/route";
const params = { params: Promise.resolve({ id: "client" }) };
const settings = {
  cadence: "WEEKLY",
  time: "09:00",
  timezone: "UTC",
  recipients: ["client@example.com"],
};
const request = (body: object) =>
  new Request("http://localhost/api/clients/client/report-schedules", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
  vi.mocked(prisma.client.findUnique).mockResolvedValue({
    id: "client",
    userId: "owner",
    timezone: "UTC",
    metaAdAccountId: "account",
  } as never);
  vi.mocked(prisma.reportSchedule.findMany).mockResolvedValue([]);
  vi.mocked(prisma.scheduledReportRun.findFirst).mockResolvedValue({
    id: "run",
  } as never);
  vi.mocked(prisma.reportSchedule.findFirst).mockResolvedValue({
    id: "schedule",
    settingsJson: JSON.stringify(settings),
  } as never);
});
describe("owner scheduled report controls", () => {
  it("requires login for reads and writes", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await GET(new Request("http://localhost"), params)).status).toBe(
      401,
    );
    expect(
      (
        await POST(
          request({ action: "prepare", scheduleId: "schedule" }),
          params,
        )
      ).status,
    ).toBe(401);
    expect(service.createManualDraft).not.toHaveBeenCalled();
  });
  it("rejects a different client owner", async () => {
    vi.mocked(prisma.client.findUnique).mockResolvedValue({
      userId: "other",
    } as never);
    expect(
      (
        await POST(
          request({ action: "prepare", scheduleId: "schedule" }),
          params,
        )
      ).status,
    ).toBe(404);
    expect(service.createManualDraft).not.toHaveBeenCalled();
  });
  it("returns private non-cacheable schedule data", async () => {
    const result = await GET(new Request("http://localhost"), params);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect((await result.json()).health.healthy).toBe(false);
  });
  it.each([
    {
      action: "save",
      settings: { ...settings, recipients: [] },
      enabled: false,
    },
    {
      action: "approve",
      runId: "run",
      digest: "a".repeat(64),
      reviewed: false,
    },
    { action: "send", runId: "" },
    { action: "save", settings: { ...settings, time: "25:00" }, enabled: true },
  ])("rejects invalid or unreviewed input %#", async (body) =>
    expect((await POST(request(body), params)).status).toBe(400),
  );
  it("does not let an action escape the current client", async () => {
    vi.mocked(prisma.scheduledReportRun.findFirst).mockResolvedValue(null);
    expect(
      (await POST(request({ action: "send", runId: "other" }), params)).status,
    ).toBe(404);
    expect(service.sendApprovedDraft).not.toHaveBeenCalled();
  });
  it("queues preparation after returning acceptance", async () => {
    vi.mocked(service.createManualDraft).mockResolvedValue({
      id: "run",
    } as never);
    expect(
      (
        await POST(
          request({ action: "prepare", scheduleId: "schedule" }),
          params,
        )
      ).status,
    ).toBe(202);
    expect(after).toHaveBeenCalled();
    expect(service.sendApprovedDraft).not.toHaveBeenCalled();
  });
  it("approval does not imply send", async () => {
    expect(
      (
        await POST(
          request({
            action: "approve",
            runId: "run",
            digest: "a".repeat(64),
            reviewed: true,
          }),
          params,
        )
      ).status,
    ).toBe(200);
    expect(service.approveScheduledDraft).toHaveBeenCalledWith(
      "run",
      "owner",
      "a".repeat(64),
    );
    expect(service.sendApprovedDraft).not.toHaveBeenCalled();
  });
  it("distinguishes queued from provider-accepted delivery", async () => {
    vi.mocked(service.sendApprovedDraft).mockResolvedValue({ accepted: false });
    const result = await POST(
      request({ action: "send", runId: "run" }),
      params,
    );
    expect(await result.json()).toEqual({ ok: false, pending: true });
  });
  it("hides public token from an unapproved draft", async () => {
    vi.mocked(prisma.reportSchedule.findMany).mockResolvedValue([
      {
        id: "schedule",
        settingsJson: JSON.stringify(settings),
        runs: [
          {
            id: "run",
            status: "READY",
            settingsJson: JSON.stringify({ settings }),
            report: {
              id: "report",
              status: "COMPLETE",
              approvedAt: null,
              shareToken: "secret",
              filePath: "deck",
              summaryJson: "{}",
            },
          },
        ],
      },
    ] as never);
    const result = await GET(new Request("http://localhost"), params);
    const json = await result.json();
    expect(json.schedules[0].runs[0].report.shareToken).toBeNull();
    expect(json.schedules[0].runs[0].report.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(json)).not.toContain('"summaryJson"');
  });
});

it.each(["DAILY", "FORTNIGHTLY"])(
  "accepts paused %s schedules through the existing owner endpoint",
  async (cadence) => {
    const next = {
      ...settings,
      cadence,
      ...(cadence === "FORTNIGHTLY" ? { anchorDate: "2026-12-07" } : {}),
    };
    expect(
      (
        await POST(
          request({ action: "save", enabled: false, settings: next }),
          params,
        )
      ).status,
    ).toBe(200);
    expect(service.saveReportSchedule).toHaveBeenCalledWith(
      "client",
      "owner",
      expect.objectContaining({ cadence, showBudget: false }),
      false,
    );
    expect(service.sendApprovedDraft).not.toHaveBeenCalled();
  },
);
it("rejects a fortnightly schedule without its anchor date before saving", async () => {
  expect(
    (
      await POST(
        request({
          action: "save",
          enabled: false,
          settings: { ...settings, cadence: "FORTNIGHTLY" },
        }),
        params,
      )
    ).status,
  ).toBe(400);
  expect(service.saveReportSchedule).not.toHaveBeenCalled();
});

it("saves wizard automation without sending the sample report", async () => {
  const result = await POST(
    request({
      action: "saveAutomation",
      settings,
      sampleReportId: "sample",
      reviewed: true,
    }),
    params,
  );
  expect(result.status).toBe(200);
  expect(service.saveAutomationSchedule).toHaveBeenCalledWith(
    "client",
    "owner",
    expect.objectContaining({ cadence: "WEEKLY" }),
    "sample",
  );
  expect(service.sendApprovedDraft).not.toHaveBeenCalled();
});
it("requires explicit review before saving automation or sending a reviewed report", async () => {
  for (const body of [
    {
      action: "saveAutomation",
      settings,
      sampleReportId: "sample",
      reviewed: false,
    },
    {
      action: "sendReviewed",
      runId: "run",
      digest: "a".repeat(64),
      reviewed: false,
    },
  ])
    expect((await POST(request(body), params)).status).toBe(400);
  expect(service.saveAutomationSchedule).not.toHaveBeenCalled();
  expect(service.sendApprovedDraft).not.toHaveBeenCalled();
});
it("approves the reviewed version before the explicit Send click delivers it", async () => {
  vi.mocked(service.sendApprovedDraft).mockResolvedValue({ accepted: true });
  const response = await POST(
    request({
      action: "sendReviewed",
      runId: "run",
      digest: "a".repeat(64),
      reviewed: true,
    }),
    params,
  );
  expect(response.status).toBe(200);
  expect(service.approveScheduledDraft).toHaveBeenCalledWith(
    "run",
    "owner",
    "a".repeat(64),
  );
  expect(
    vi.mocked(service.approveScheduledDraft).mock.invocationCallOrder[0],
  ).toBeLessThan(
    vi.mocked(service.sendApprovedDraft).mock.invocationCallOrder[0],
  );
});
it("never sends after a stale review is rejected", async () => {
  vi.mocked(service.approveScheduledDraft).mockRejectedValueOnce(
    new (await import("@/lib/service-error")).ServiceError(
      "Report changed",
      409,
    ),
  );
  expect(
    (
      await POST(
        request({
          action: "sendReviewed",
          runId: "run",
          digest: "a".repeat(64),
          reviewed: true,
        }),
        params,
      )
    ).status,
  ).toBe(409);
  expect(service.sendApprovedDraft).not.toHaveBeenCalled();
});
it("retries the same accepted or pending delivery without reapproving", async () => {
  vi.mocked(prisma.scheduledReportRun.findFirst).mockResolvedValue({
    id: "run",
    status: "SENDING",
    approvalDigest: "a".repeat(64),
  } as never);
  vi.mocked(service.sendApprovedDraft).mockResolvedValue({ accepted: false });
  expect(
    (
      await POST(
        request({
          action: "sendReviewed",
          runId: "run",
          digest: "a".repeat(64),
          reviewed: true,
        }),
        params,
      )
    ).status,
  ).toBe(200);
  expect(service.approveScheduledDraft).not.toHaveBeenCalled();
  expect(service.sendApprovedDraft).toHaveBeenCalledWith("run", "owner");
});

it("saves the reviewed API wizard setup without generating a sample",async()=>{
  const response=await POST(request({action:"saveWizardSchedule",uploadSessionId:"00000000-0000-4000-8000-000000000001",reviewed:true,settings:{...settings,intervalDays:3,anchorDate:"2027-01-01",reportDays:7,reportType:"WEEKLY"}}),params);
  expect(response.status).toBe(200);
  expect(service.saveWizardSchedule).toHaveBeenCalledWith("client","owner",expect.objectContaining({intervalDays:3,reportDays:7}),"00000000-0000-4000-8000-000000000001",undefined,undefined);
});

it("forwards a stable save request and the selected schedule ID", async () => {
  const requestId = "a736670e-1305-49ed-b7a1-bd34d56731d2";
  const response = await POST(request({ action: "saveWizardSchedule", requestId, replacesScheduleId: "selected-schedule", uploadSessionId: "00000000-0000-4000-8000-000000000001", reviewed: true, settings: { ...settings, intervalDays: 7, anchorDate: "2099-01-01", reportType: "WEEKLY" } }), params);
  expect(response.status).toBe(200);
  expect(service.saveWizardSchedule).toHaveBeenCalledWith("client", "owner", expect.anything(), "00000000-0000-4000-8000-000000000001", "selected-schedule", requestId);
});
