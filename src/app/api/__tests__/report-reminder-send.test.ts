import { beforeEach, afterEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  send: vi.fn(),
  preview: vi.fn(),
  limit: vi.fn(),
  cancel: vi.fn(),
  routines:vi.fn(),
}));
vi.mock("@/lib/prisma",()=>({prisma:{reportingRoutine:{findMany:m.routines}}}));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: m.limit }));
vi.mock("@/lib/report-delivery/manual", async () => {
  const original = await vi.importActual<
    typeof import("@/lib/report-delivery/manual")
  >("@/lib/report-delivery/manual");
  return {
    ...original,
    sendManualReport: m.send,
    reportEmailPreview: m.preview,
    cancelManualReportEmail: m.cancel,
  };
});
import { POST, GET, DELETE } from "../reports/[id]/send-email/route";
import { ServiceError } from "@/lib/service-error";
const params = { params: Promise.resolve({ id: "report" }) };
const request = (body: unknown = { to: "client@example.test" }) =>
  new Request("https://nextreport.net/api/reports/report/send-email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.limit.mockResolvedValue(null);
  m.routines.mockResolvedValue([]);
  m.send.mockResolvedValue({ accepted: true, key: "intent" });
});
it("uses authenticated ownership and returns accepted or pending truthfully", async () => {
  expect((await POST(request(), params)).status).toBe(200);
  expect(m.send).toHaveBeenCalledWith(
    "report",
    "owner",
    expect.objectContaining({ to: ["client@example.test"] }),
  );
  m.send.mockResolvedValue({ accepted: false, busy: true });
  const queued = await POST(request(), params);
  expect(queued.status).toBe(202);
  expect((await queued.json()).success).toBe(false);
});
it("does not send unauthenticated, malformed or cross-origin requests", async () => {
  m.auth.mockResolvedValue(null);
  expect((await POST(request(), params)).status).toBe(401);
  expect((await GET(request(), params)).status).toBe(401);
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  expect((await POST(request({ to: "bad" }), params)).status).toBe(400);
  const foreign = request();
  foreign.headers.set("origin", "https://evil.test");
  expect((await POST(foreign, params)).status).toBe(403);
  expect(m.send).not.toHaveBeenCalled();
});
it("preserves service ownership and reviewed-version errors", async () => {
  m.send.mockRejectedValue(new ServiceError("Not found", 404));
  expect((await POST(request(), params)).status).toBe(404);
  m.send.mockRejectedValue(new ServiceError("Report changed", 409));
  expect((await POST(request(), params)).status).toBe(409);
});

it("returns only public email setup fields from its owner-only preview", async () => {
  m.preview.mockResolvedValue({
    report: {
      clientId:"client",platform:"META",reportType:"WEEKLY",shareToken:"report-share-token",
      client: { accountName: "Business" },
      filePath: "private/file",
      emailsSent: 0,
    },
    user: {
      email: "owner@example.test",
      emailVerified: new Date(),
      metaAccessToken: "DO_NOT_EXPOSE",
    },
    recipients: { to: [], cc: [], bcc: [] },
    pending: null,
    digest: "a".repeat(64),
    summary: { reportType: "Weekly", dateRange: "December" },
  });
  const response = await GET(request(), params);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const text = await response.text();
  expect(text).not.toContain("DO_NOT_EXPOSE");
  expect(text).not.toContain("private/file");
  const preview = JSON.parse(text);
  expect(preview.subject).toBe("Business — Weekly Meta Ads Report — December");
  expect(preview.defaultMessage).toContain("Hi Business,");
  expect(preview.defaultMessage).toContain("Weekly Performance Report (Meta Ads) for December");
  expect(preview.defaultMessage).toContain("https://nextreport.net/r/report-share-token");
  expect(m.send).not.toHaveBeenCalled();
});
it("passes only owner-scoped cancellation requests to the service", async () => {
  m.cancel.mockResolvedValue({ cancelled: true });
  const body = { requestId: "11111111-1111-4111-8111-111111111111" };
  expect((await DELETE(request(body), params)).status).toBe(200);
  expect(m.cancel).toHaveBeenCalledWith("report", "owner", body.requestId);
  expect((await DELETE(request({ requestId: "bad" }), params)).status).toBe(
    400,
  );
});

afterEach(()=>vi.unstubAllEnvs());
it("accepts the configured public origin behind Hostinger’s loopback proxy",async()=>{
 vi.stubEnv("NEXTAUTH_URL","https://nextreport.net");const req=new Request("http://localhost:3001/api/reports/report/send-email",{method:"POST",headers:{"Content-Type":"application/json",origin:"https://nextreport.net"},body:JSON.stringify({to:"client@example.test"})});
 expect((await POST(req,params)).status).toBe(200);
});
