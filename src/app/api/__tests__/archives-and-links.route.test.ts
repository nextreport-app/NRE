import { beforeEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  manualCopies: true,
  auth: vi.fn(),
  preserve: vi.fn(),
  owned: vi.fn(),
  active: vi.fn(),
  download: vi.fn(),
  readLink: vi.fn(),
  saveLink: vi.fn(),
  rate: vi.fn(),
  sharing: vi.fn(),
}));
vi.mock("@/lib/report-archives/features",()=>({get REPORT_COPY_MANAGEMENT_ENABLED(){return m.manualCopies;}}));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: { reportArchive: { updateMany: m.sharing } },
}));
vi.mock("@/lib/report-archives/service", () => ({
  preserveReviewedReport: m.preserve,
  ownedArchive: m.owned,
  activeArchiveByToken: m.active,
}));
vi.mock("@/lib/reporting-automation/service", () => ({
  readAutomationLink: m.readLink,
  saveAutomationLink: m.saveLink,
}));
vi.mock("@/lib/report-download-response", () => ({
  reportDownloadResponse: m.download,
}));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: m.rate }));
import { POST as preserve } from "../reports/[id]/archive/route";
import { GET as ownerDownload } from "../r/owner/[id]/download/route";
import { GET as ownerLogo } from "../r/owner/[id]/agency-logo/route";
import { GET as publicDownload } from "../r/a/[token]/download/route";
import { POST as sharing } from "../report-archives/[id]/route";
import {
  GET as readLink,
  POST as saveLink,
} from "../clients/[id]/routine-automation/route";
const params = { params: Promise.resolve({ id: "owned" }) };
const req = (body: unknown = {}, origin?: string) =>
  new Request("https://nextreport.net/api/report", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(origin ? { origin } : {}),
    },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.manualCopies=true;
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.rate.mockResolvedValue(null);
  m.preserve.mockResolvedValue({
    id: "copy",
    expiresAt: new Date().toISOString(),
  });
  m.owned.mockResolvedValue(null);
  m.active.mockResolvedValue(null);
  m.readLink.mockResolvedValue({ current: null, schedules: [] });
  m.sharing.mockResolvedValue({ count: 1 });
  m.download.mockResolvedValue(new Response("private bytes"));
});
it("requires ownership/auth even for the owner download alias under the public URL prefix", async () => {
  m.auth.mockResolvedValue(null);
  expect((await ownerDownload(req(), params)).status).toBe(401);
  expect((await ownerLogo(req(), params)).status).toBe(401);
  expect(
    (await preserve(req({ expectedDigest: "a".repeat(64) }), params)).status,
  ).toBe(401);
  expect(m.download).not.toHaveBeenCalled();
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  expect((await ownerDownload(req(), params)).status).toBe(404);
  expect(m.owned).toHaveBeenCalledWith("owned", "owner");
  m.owned.mockResolvedValue({
    filePath: "private/snapshot",
    fileName: "Snapshot.pptx",
  });
  expect((await ownerDownload(req(), params)).status).toBe(200);
  expect(m.download).toHaveBeenCalledWith(
    expect.anything(),
    "private/snapshot",
    "Snapshot.pptx",
  );
});
it("public downloads require an active, unexpired, non-revoked archive token", async () => {
  const ctx = { params: Promise.resolve({ token: "token" }) };
  expect((await publicDownload(req(), ctx)).status).toBe(404);
  expect(m.download).not.toHaveBeenCalled();
  m.active.mockResolvedValue({
    filePath: "private/snapshot",
    fileName: "Snapshot.pptx",
  });
  expect((await publicDownload(req(), ctx)).status).toBe(200);
});
it("preserving requires a reviewed digest, same-origin write and authenticated owner", async () => {
  expect((await preserve(req(), params)).status).toBe(400);
  expect(
    (
      await preserve(
        req({ expectedDigest: "a".repeat(64) }, "https://foreign.test"),
        params,
      )
    ).status,
  ).toBe(403);
  expect(m.preserve).not.toHaveBeenCalled();
  expect(
    (await preserve(req({ expectedDigest: "a".repeat(64) }), params)).status,
  ).toBe(200);
  expect(m.preserve).toHaveBeenCalledWith("owned", "owner", "a".repeat(64));
});
it("link reads are private and writes bind the owner and reviewed versions", async () => {
  const r = await readLink(
    new Request(
      "https://nextreport.net/api/clients/owned/routine-automation?routineId=extra",
    ),
    params,
  );
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toBe("private, no-store");
  expect(m.readLink).toHaveBeenCalledWith("owned", "owner", "extra");
  const body = {
    routineId: "extra",
    scheduleId: "schedule",
    expectedCycleToken: "cycle",
    expectedVersion: null,
  };
  expect((await saveLink(req(body), params)).status).toBe(200);
  expect(m.saveLink).toHaveBeenCalledWith("owned", "owner", body);
  expect(
    (await saveLink(req({ ...body, expectedCycleToken: undefined }), params))
      .status,
  ).toBe(400);
  expect(
    (await saveLink(req(body, "https://foreign.test"), params)).status,
  ).toBe(403);
});
it("shared-link revocation and restoration remain owner scoped", async () => {
  expect((await sharing(req({ shared: false }), params)).status).toBe(200);
  expect(m.sharing.mock.calls[0][0].where.client).toEqual({ userId: "owner" });
  expect(m.sharing.mock.calls[0][0].data.revokedAt).toBeInstanceOf(Date);
  m.sharing.mockResolvedValue({ count: 0 });
  expect((await sharing(req({ shared: true }), params)).status).toBe(404);
});

it("disables new manual copies while leaving existing snapshot read routes intact",async()=>{
 m.manualCopies=false;
 expect((await preserve(req({expectedDigest:"a".repeat(64)}),params)).status).toBe(404);
 expect(m.preserve).not.toHaveBeenCalled();
});
