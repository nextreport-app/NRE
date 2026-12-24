vi.mock("@/lib/social/coach-capture", () => ({ runCoachCaptures: vi.fn().mockResolvedValue({processed:0,captured:0}) }));
vi.mock("@/lib/social/coach-mailer", () => ({ queueCoachReminders: vi.fn().mockResolvedValue({checked:0,queued:0}) }));
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("next-auth", () => ({
  default: () => ({ auth: (callback: unknown) => callback }),
}));
vi.mock("@/lib/auth.config", () => ({ default: {} }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    reportSchedulerState: { upsert: vi.fn() },
    scheduledReportRun: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) },
  },
}));
vi.mock("@/lib/report-schedules/service", () => ({
  enqueueDueSchedules: vi.fn().mockResolvedValue(0),
  processScheduledRun: vi.fn(),
  retryScheduledDelivery: vi.fn(),
}));
vi.mock("@/lib/email-delivery", () => ({
  retryPendingEmails: vi
    .fn()
    .mockResolvedValue({ checked: 0, accepted: 0, failed: 0 }),
}));
import proxy from "@/proxy";
import { GET } from "../cron/report-schedules/route";
import { prisma } from "@/lib/prisma";
const guard = proxy as unknown as (request: NextRequest) => Response;
function request(path: string, secret?: string) {
  const req = new NextRequest(`https://nextreport.net${path}`, {
    headers: secret ? { authorization: `Bearer ${secret}` } : {},
  });
  Object.defineProperty(req, "auth", { value: null });
  return req;
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "existing-other-jobs-key");
  vi.stubEnv("REPORT_SCHEDULER_CRON_SECRET", "dedicated-scheduler-key");
  vi.stubEnv("REPORT_SCHEDULER_ENABLED", "true");
});
afterEach(() => vi.unstubAllEnvs());
describe("scheduler entry boundary and handler agree", () => {
  it("lets a dedicated scheduler key through without a browser login and completes its tick", async () => {
    const req = request(
      "/api/cron/report-schedules",
      "dedicated-scheduler-key",
    );
    expect(guard(req).headers.get("x-middleware-next")).toBe("1");
    const result = await GET(req);
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({
      ok: true,
      enqueued: 0,
      processed: 0,
      remaining: 0,
    });
    expect(prisma.reportSchedulerState.upsert).toHaveBeenCalledOnce();
  });
  it("supports dedicated-only setup without the global key", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const req = request(
      "/api/cron/report-schedules",
      "dedicated-scheduler-key",
    );
    expect(guard(req).headers.get("x-middleware-next")).toBe("1");
    expect((await GET(req)).status).toBe(200);
  });
  it.each([undefined, "wrong", "existing-other-jobs-key"])(
    "rejects missing/wrong/global-only credentials before the scheduler: %s",
    (secret) => {
      expect(guard(request("/api/cron/report-schedules", secret)).status).toBe(
        401,
      );
      expect(prisma.reportSchedulerState.upsert).not.toHaveBeenCalled();
    },
  );
  it("preserves the legacy global-key setup when no dedicated key is configured", async () => {
    vi.stubEnv("REPORT_SCHEDULER_CRON_SECRET", "");
    const req = request(
      "/api/cron/report-schedules",
      "existing-other-jobs-key",
    );
    expect(guard(req).headers.get("x-middleware-next")).toBe("1");
    expect((await GET(req)).status).toBe(200);
  });
  it.each([
    "/api/cron/budget-monitor",
    "/api/cron/performance-monitor",
    "/api/cron/trial-reminders",
    "/api/jobs/generate-report",
    "/api/cron/report-schedules/anything",
  ])(
    "does not let the scheduler key authorize other worker paths: %s",
    (path) => {
      expect(guard(request(path, "dedicated-scheduler-key")).status).toBe(401);
      expect(
        guard(request(path, "existing-other-jobs-key")).headers.get(
          "x-middleware-next",
        ),
      ).toBe("1");
    },
  );
  it("does not let the new bearer credential bypass account authentication", () => {
    expect(
      guard(request("/api/account", "dedicated-scheduler-key")).headers.get(
        "location",
      ),
    ).toContain("/login");
  });
});


it.each(["/clients", "/admin"])("keeps signed-out %s redirects on the public host behind the reverse proxy", path => {
  vi.stubEnv("NEXTAUTH_URL", "https://nextreport.net");
  const req = new NextRequest(`https://localhost:3001${path}`);
  Object.defineProperty(req, "auth", {value:null});
  const location = new URL(guard(req).headers.get("location")!);
  expect(location.origin).toBe("https://nextreport.net");
  expect(location.searchParams.get("callbackUrl")).toBe(path);
});
it("keeps signed-in login returns on the public host without accepting an external callback",()=>{
  vi.stubEnv("NEXTAUTH_URL", "https://nextreport.net");
  const req = new NextRequest("https://localhost:3001/login?callbackUrl=https://untrusted.example/");
  Object.defineProperty(req,"auth",{value:{user:{id:"owner"}}});
  expect(new URL(guard(req).headers.get("location")!).origin).toBe("https://nextreport.net");
});

it.each(['/api/google-ads/connect','/api/tiktok/connect','/api/clients/one/connections/google-ads','/api/clients/one/connections/tiktok','/api/clients/one/website-report/analyze'])('gates deferred reporting without invoking an external provider: %s',async path=>{
 const result=guard(request(path));
 expect(result.status).toBe(503);
 expect(await result.json()).toMatchObject({code:'REPORTING_COMING_SOON'});
});
it.each(['/api/meta/connect','/api/google-drive/connect','/api/auth/signin/google','/api/ga4/connect','/api/gsc/connect','/api/website-overview','/api/search-console-overview','/api/clients/one/performance-report','/api/clients/one/ga4-property','/api/clients/one/gsc-site','/api/clients/one/connections/ga4','/api/clients/one/connections/gsc','/api/performance/website','/api/performance/search'])('preserves Meta and account/export endpoints: %s',path=>{
 expect(guard(request(path)).status).not.toBe(503);
});

it("protects Compass and preserves its selected client on sign-in",()=>{const response=guard(request("/compass?client=one"));expect(response.status).toBe(307);const target=new URL(response.headers.get("location")!);expect(target.pathname).toBe("/login");expect(target.searchParams.get("callbackUrl")).toBe("/compass?client=one");});
