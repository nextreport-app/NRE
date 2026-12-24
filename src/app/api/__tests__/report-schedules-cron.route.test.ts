vi.mock("@/lib/compass/schedules",()=>({runCompassSchedules:vi.fn().mockResolvedValue({checked:0,failed:0,accepted:0,remaining:0})}));
vi.mock("@/lib/social/coach-capture", () => ({ runCoachCaptures: vi.fn().mockResolvedValue({processed:0,captured:0}) }));
vi.mock("@/lib/social/coach-mailer", () => ({ queueCoachReminders: vi.fn().mockResolvedValue({checked:0,queued:0}) }));
vi.mock("@/lib/email-delivery", () => ({
  retryPendingEmails: vi
    .fn()
    .mockResolvedValue({ checked: 0, accepted: 0, failed: 0 }),
}));
import { runCompassSchedules } from "@/lib/compass/schedules";
import { retryPendingEmails } from "@/lib/email-delivery";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({
  prisma: {
    reportSchedulerState: { upsert: vi.fn() },
    scheduledReportRun: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn() },
  },
}));
vi.mock("@/lib/report-schedules/service", () => ({
  enqueueDueSchedules: vi.fn(),
  processScheduledRun: vi.fn(),
  retryScheduledDelivery: vi.fn(),
}));
import { prisma } from "@/lib/prisma";
import * as service from "@/lib/report-schedules/service";
import { GET } from "../cron/report-schedules/route";
const request = (secret = "test-secret") =>
  new Request("http://localhost/api/cron/report-schedules", {
    headers: { authorization: `Bearer ${secret}` },
  });
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("REPORT_SCHEDULER_CRON_SECRET", "");
  vi.stubEnv("CRON_SECRET", "test-secret");
  vi.stubEnv("REPORT_SCHEDULER_ENABLED", "true");
  vi.mocked(prisma.scheduledReportRun.findMany).mockResolvedValue([]);
  vi.mocked(service.enqueueDueSchedules).mockResolvedValue(0);
});
afterEach(() => vi.unstubAllEnvs());
describe("private scheduler tick", () => {
  it("requires configuration and authentication", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(request())).status).toBe(503);
    vi.stubEnv("CRON_SECRET", "test-secret");
    expect((await GET(request("wrong"))).status).toBe(401);
    expect(prisma.reportSchedulerState.upsert).not.toHaveBeenCalled();
    expect(runCompassSchedules).not.toHaveBeenCalled();
  });
  it("does not advertise a heartbeat when disabled", async () => {
    vi.stubEnv("REPORT_SCHEDULER_ENABLED", "false");
    expect((await GET(request())).status).toBe(503);
    expect(prisma.reportSchedulerState.upsert).not.toHaveBeenCalled();
    expect(runCompassSchedules).not.toHaveBeenCalled();
  });
  it("updates health and resumes draft preparation separately from explicit sends", async () => {
    vi.mocked(prisma.scheduledReportRun.findMany).mockResolvedValue([
      { id: "draft", status: "GENERATING" },
      { id: "delivery", status: "SENDING" },
    ] as never);
    const result = await GET(request());
    expect(result.status).toBe(200);
    expect(prisma.reportSchedulerState.upsert).toHaveBeenCalled();
    expect(service.processScheduledRun).toHaveBeenCalledWith("draft");
    expect(service.retryScheduledDelivery).toHaveBeenCalledWith("delivery");
    expect(service.retryScheduledDelivery).not.toHaveBeenCalledWith("draft");
  });
});

it("does not publish a successful heartbeat when tick preparation throws", async () => {
  vi.mocked(service.enqueueDueSchedules).mockRejectedValueOnce(
    Error("Synthetic preparation outage"),
  );
  expect((await GET(request())).status).toBe(500);
  expect(prisma.reportSchedulerState.upsert).not.toHaveBeenCalled();
  expect(retryPendingEmails).not.toHaveBeenCalled();
});
it("retries only existing delivery intents after processing", async () => {
  const result = await GET(request());
  expect(result.status).toBe(200);
  expect(retryPendingEmails).toHaveBeenCalledWith(10);
  expect(
    vi.mocked(retryPendingEmails).mock.invocationCallOrder[0],
  ).toBeLessThan(
    vi.mocked(prisma.reportSchedulerState.upsert).mock.invocationCallOrder[0],
  );
});

it("accepts a dedicated scheduler key without changing the existing global cron key", async () => {
  vi.stubEnv("REPORT_SCHEDULER_CRON_SECRET", "scheduler-only-key");
  expect((await GET(request("test-secret"))).status).toBe(401);
  expect(service.enqueueDueSchedules).not.toHaveBeenCalled();
  expect((await GET(request("scheduler-only-key"))).status).toBe(200);
  expect(process.env.CRON_SECRET).toBe("test-secret");
});
it("supports activation with a dedicated key even when the global key is unavailable", async () => {
  vi.stubEnv("CRON_SECRET", "");
  vi.stubEnv("REPORT_SCHEDULER_CRON_SECRET", "scheduler-only-key");
  expect((await GET(request("scheduler-only-key"))).status).toBe(200);
});

it("runs opted-in Compass work and exposes its failures without suppressing existing scheduler work",async()=>{
 vi.mocked(runCompassSchedules).mockResolvedValueOnce({checked:1,accepted:0,failed:1,remaining:3});
 const response=await GET(request());const body=await response.json();expect(body.compass.checked).toBe(1);expect(body.failures).toBe(1);expect(body.remaining).toBe(3);expect(prisma.reportSchedulerState.upsert).toHaveBeenCalled();
});

it.each([0, 1])("reports failed email retries alongside %i Compass failures without losing the tick heartbeat", async (failed) => {
  const emailRetries = { checked: 3, accepted: 1, failed: 2 };
  vi.mocked(retryPendingEmails).mockResolvedValueOnce(emailRetries);
  vi.mocked(runCompassSchedules).mockResolvedValueOnce({
    checked: 1, accepted: 1 - failed, failed, remaining: 0,
  });
  const response = await GET(request());
  expect(await response.json()).toMatchObject({
    ok: true, emailRetries, failures: 2 + failed,
  });
  expect(prisma.reportSchedulerState.upsert).toHaveBeenCalledOnce();
});

it("signals failed and quarantined runs even on a healthy timer tick", async () => {
  vi.mocked(prisma.scheduledReportRun.findMany).mockResolvedValueOnce([
    { id: "draft", status: "GENERATING" },
    { id: "mail", status: "SENDING" },
  ] as never);
  vi.mocked(prisma.scheduledReportRun.count).mockResolvedValueOnce(2);
  const response = await GET(request());
  expect(await response.json()).toMatchObject({ processed: 2, failures: 2, remaining: 0 });
  expect(prisma.scheduledReportRun.count).toHaveBeenCalledWith({
    where: { id: { in: ["draft", "mail"] }, status: { in: ["FAILED", "REVIEW"] } },
  });
  expect(prisma.reportSchedulerState.upsert).toHaveBeenCalledOnce();
});

it("counts eligible runs beyond the fetched batch after processing", async () => {
  const pending = Array.from({ length: 15 }, (_, i) => ({ id: String(i), status: "PENDING" }));
  vi.mocked(prisma.scheduledReportRun.findMany).mockResolvedValueOnce(pending as never);
  vi.mocked(prisma.scheduledReportRun.count).mockResolvedValueOnce(0).mockResolvedValueOnce(1);
  const result = await GET(request());
  expect(await result.json()).toMatchObject({ failures: 0, remaining: 1, processed: 15 });
  expect(prisma.scheduledReportRun.count).toHaveBeenLastCalledWith({
    where: { OR: [{ status: "SENDING" }, expect.objectContaining({
      status: { in: ["PENDING", "PREPARING", "GENERATING"] },
      OR: expect.arrayContaining([{ leaseUntil: { lte: expect.any(Date) } }]),
    })] },
  });
});
