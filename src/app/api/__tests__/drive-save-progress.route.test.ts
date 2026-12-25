import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  report: vi.fn(),
  user: vi.fn(),
  count: vi.fn(),
  clientWrite: vi.fn(),
  reportWrite: vi.fn(),
  save: vi.fn(),
  tx: vi.fn(),
  reserve: vi.fn(),
  release: vi.fn(),
  read: vi.fn(),
}));
vi.mock("@/lib/drive-export-guard", () => ({ reserveDriveExport: m.reserve, releaseDriveExport: m.release }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    report: { findUnique: m.report },
    user: { findUnique: m.user },
    $transaction: m.tx,
  },
}));
vi.mock("@/lib/storage", () => ({
  readReportFile: m.read,
}));
vi.mock("@/lib/google-drive", () => ({
  DEFAULT_DRIVE_FOLDER_NAME: "Drive Folder",
  saveReportToDriveFolder: m.save,
}));
vi.mock("@/lib/client-provider-connections", () => ({
  resolveClientUser: async (u: object) => u,
  clientProviderWriteWhere: () => ({
    providerConnections: {
      some: { id: "client-drive", credentials: "snapshot" },
    },
  }),
}));
import { POST } from "../reports/[id]/save-to-drive/route";
import { ServiceError } from "@/lib/service-error";
import { GoogleDriveUploadRejectedError } from "@/lib/google-drive-errors";
beforeEach(() => {
  vi.clearAllMocks();
  m.reserve.mockResolvedValue({ key: "local-lease", expiresAt: new Date("2099-01-01") });
  m.release.mockResolvedValue(undefined);
  m.read.mockResolvedValue(Buffer.from("pptx"));
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.report.mockResolvedValue({
    id: "report",
    status: "COMPLETE",
    filePath: "saved",
    fileName: "report.pptx",
    summaryJson: "version",
    client: { id: "client", userId: "owner" },
  });
  m.user.mockResolvedValue({ googleRefreshToken: "client-token" });
  m.count.mockResolvedValue(1);
  m.clientWrite.mockResolvedValue({ count: 1 });
  m.reportWrite.mockResolvedValue({ count: 1 });
  m.tx.mockImplementation(
    async (
      fn: (tx: {
        client: { count: typeof m.count, updateMany: typeof m.clientWrite };
        report: { updateMany: typeof m.reportWrite };
      }) => Promise<unknown>,
    ) =>
      fn({
        client: { count: m.count, updateMany: m.clientWrite },
        report: { updateMany: m.reportWrite },
      }),
  );
  m.save.mockImplementation(
    async ({ onProgress }: { onProgress?: (n: number) => void }) => {
      for (const n of [40, 60, 80]) onProgress?.(n);
      return { webViewLink: "https://slides.test/saved" };
    },
  );
});
const invoke = (stream = true, shareByLink?: unknown, folderId = "folder-b") =>
  POST(
    new Request("https://app.test/api/reports/report/save-to-drive", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(stream ? { Accept: "application/x-ndjson" } : {}),
      },
      body: JSON.stringify({ folderId, shareByLink }),
    }),
    { params: Promise.resolve({ id: "report" }) },
  );
it("streams only completed steps and ends at 100 after profile-guarded persistence", async () => {
  const r = await invoke();
  expect(r.headers.get("content-type")).toContain("ndjson");
  const events = (await r.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(events.map((e) => e.progress)).toEqual([0, 20, 40, 60, 80, 100]);
  expect(events.at(-1).url).toBe("https://slides.test/saved");
  expect(m.save.mock.calls[0][0].refreshToken).toBe("client-token");
  expect(m.clientWrite.mock.calls[0][0].where).toMatchObject({
    id: "client",
    userId: "owner",
    providerConnections: {
      some: { id: "client-drive", credentials: "snapshot" },
    },
  });
});
it("does not publish success or replace the folder when the profile changed", async () => {
  m.clientWrite.mockResolvedValue({ count: 0 });
  const r = await invoke();
  const events = (await r.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(events.at(-1).error).toContain("profile changed");
  expect(events.some((e) => e.progress === 100)).toBe(false);
  expect(m.reportWrite).not.toHaveBeenCalled();
});
it("excludes private links from email and only publishes on explicit opt-in", async () => {
  await invoke(false);
  expect(m.save.mock.calls[0][0].shareByLink).toBe(false);
  expect(m.reportWrite.mock.calls[0][0].data.slidesUrl).toBeNull();
  await invoke(false, true);
  expect(m.save.mock.calls[1][0].shareByLink).toBe(true);
  expect(m.reportWrite.mock.calls[1][0].data.slidesUrl).toBe("https://slides.test/saved");
});
it("retains the custom folder but checks ownership when exporting to My Drive", async () => {
  expect((await invoke(false, false, "root")).status).toBe(200);
  expect(m.clientWrite).not.toHaveBeenCalled();
  expect(m.count).toHaveBeenCalledWith({ where: expect.objectContaining({ userId: "owner" }) });
  m.count.mockResolvedValueOnce(0);
  expect((await invoke(false, false, "root")).status).toBe(409);
});
it("rejects a string opt-in before uploading", async () => {
  expect((await invoke(false, "false")).status).toBe(400);
  expect(m.save).not.toHaveBeenCalled();
});
it("retains ordinary JSON compatibility", async () => {
  const r = await invoke(false);
  expect(r.status).toBe(200);
  expect((await r.json()).url).toBe("https://slides.test/saved");
});
it("rejects unapproved drafts and other owners before opening the provider", async () => {
  m.report
    .mockResolvedValueOnce({
      requiresApproval: true,
      approvedAt: null,
      client: { userId: "owner" },
    })
    .mockResolvedValueOnce({ client: { userId: "other" } });
  expect((await invoke()).status).toBe(409);
  expect((await invoke()).status).toBe(404);
  expect(m.save).not.toHaveBeenCalled();
  expect(m.reserve).not.toHaveBeenCalled();
});

it("rejects overlapping exports before a second provider upload", async () => {
  let held = false;
  m.reserve.mockImplementation(async () => {
    if (held) throw new ServiceError("Check Google Drive before trying again.", 409);
    held = true;
    return { key: "local-lease", expiresAt: new Date("2099-01-01") };
  });
  let finish!: () => void;
  const completed = new Promise<void>(resolve => { finish = resolve; });
  m.save.mockImplementation(async ({ onProgress }) => { onProgress?.(40); await completed; return { webViewLink: "https://slides.test/saved" }; });
  const first = invoke(false);
  try {
    await vi.waitFor(() => expect(m.save).toHaveBeenCalledTimes(1));
    expect((await invoke(false)).status).toBe(409);
  } finally { finish(); }
  expect((await first).status).toBe(200);
  expect(m.save).toHaveBeenCalledTimes(1);
  expect(m.release).not.toHaveBeenCalled();
});

it("allows a retry after a source read fails before the provider can create a file", async () => {
  m.read.mockRejectedValueOnce(Error("Synthetic storage unavailable"));
  expect((await invoke(false)).status).toBe(500);
  expect(m.save).not.toHaveBeenCalled();
  expect(m.release).toHaveBeenCalledTimes(1);
});

it("releases a definitively rejected upload but retains an ambiguous write guard", async () => {
  m.save.mockImplementationOnce(async ({ onProgress }) => { onProgress?.(40); throw new GoogleDriveUploadRejectedError("Synthetic folder rejection", 403); });
  expect((await invoke(false)).status).toBe(400);
  expect(m.release).toHaveBeenCalledTimes(1);
  m.release.mockClear();
  m.save.mockImplementationOnce(async ({ onProgress }) => { onProgress?.(40); throw Error("Synthetic connection dropped after write started"); });
  const uncertain = await invoke(false);
  expect(uncertain.status).toBe(503);
  expect((await uncertain.json()).message).toContain("Check your Drive folder");
  expect(m.release).not.toHaveBeenCalled();
});
