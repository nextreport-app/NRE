import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ auth: vi.fn(), report: vi.fn(), account: vi.fn(), update: vi.fn(), reserve: vi.fn(), release: vi.fn(), read: vi.fn(), token: vi.fn(), upload: vi.fn(), share: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { report: { findUnique: m.report, update: m.update }, account: { findFirst: m.account } } }));
vi.mock("@/lib/storage", () => ({ readReportFile: m.read }));
vi.mock("@/lib/drive-export-guard", () => ({ reserveDriveExport: m.reserve, releaseDriveExport: m.release }));
vi.mock("@/lib/google-drive", () => ({ GOOGLE_DRIVE_SCOPE: "drive.file", getFreshGoogleAccessToken: m.token, uploadPptxAsGoogleSlides: m.upload, shareFilePublicly: m.share }));
import { POST } from "../reports/[id]/slides/route";
import { GoogleDriveUploadRejectedError } from "@/lib/google-drive-errors";
import { ServiceError } from "@/lib/service-error";
const invoke = (shareByLink?: unknown) => POST(new Request("https://nextreport.net/api/reports/report/slides", { method: "POST", body: shareByLink === undefined ? undefined : JSON.stringify({shareByLink}) }), { params: Promise.resolve({ id: "report" }) });
beforeEach(() => {
  vi.resetAllMocks();
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.report.mockResolvedValue({ id: "report", status: "COMPLETE", filePath: "source", fileName: "report.pptx", client: { userId: "owner" } });
  m.account.mockResolvedValue({ refresh_token: "private-test-only", scope: "drive.file" });
  m.reserve.mockResolvedValue({ key: "lease", expiresAt: new Date("2099-01-01") });
  m.read.mockResolvedValue(Buffer.from("pptx")); m.token.mockResolvedValue("private-test-only");
  m.upload.mockResolvedValue({ id: "file", webViewLink: "https://slides.test/file" });
});
it("reuses saved links and rejects duplicate reservations before uploading", async () => {
  m.report.mockResolvedValueOnce({ status: "COMPLETE", filePath: "source", slidesUrl: "https://slides.test/existing", client: { userId: "owner" } });
  expect(await (await invoke()).json()).toEqual({ url: "https://slides.test/existing", existing: true }); expect(m.reserve).not.toHaveBeenCalled();
  m.reserve.mockRejectedValue(new ServiceError("Already exporting", 409));
  expect((await invoke()).status).toBe(409); expect(m.upload).not.toHaveBeenCalled();
});
it("retains a completed export's guard and keeps an ambiguous upload for review", async () => {
  expect((await invoke()).status).toBe(200); expect(m.share).not.toHaveBeenCalled(); expect(m.release).not.toHaveBeenCalled();
  m.upload.mockRejectedValueOnce(Error("Synthetic network loss"));
  const result = await invoke(); expect(result.status).toBe(503); expect((await result.json()).error).toContain("Check Google Drive"); expect(m.release).not.toHaveBeenCalled();
});
it("only shares new slides on boolean opt-in", async () => {
  expect((await invoke("true")).status).toBe(400);
  expect(m.upload).not.toHaveBeenCalled();
  expect((await invoke(true)).status).toBe(200);
  expect(m.share).toHaveBeenCalledWith("private-test-only", "file");
});
it("releases a definitively rejected upload but keeps timeout ambiguity protected", async () => {
  m.upload.mockRejectedValueOnce(new GoogleDriveUploadRejectedError("Rejected", 403));
  expect((await invoke()).status).toBe(500); expect(m.release).toHaveBeenCalledTimes(1);
  m.release.mockClear(); m.upload.mockRejectedValueOnce(new GoogleDriveUploadRejectedError("Timeout", 408));
  expect((await invoke()).status).toBe(503); expect(m.release).not.toHaveBeenCalled();
});
