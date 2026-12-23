import { beforeEach, expect, it, vi } from "vitest";
import type { ReportData } from "../report-data";
import { loadWizardUploadSession, wizardUploadSource, WIZARD_UPLOAD_SESSION_VERSION } from "../wizard-upload-session";
import { loadWizardPreviewReportCache, saveWizardPreviewReportCache } from "../wizard-preview-cache";
const m = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/storage", () => ({ readWizardUploadSessionBlob: m.read, saveWizardUploadSessionBlob: m.save, deleteWizardUploadSessionBlob: m.remove }));
const id = "550e8400-e29b-41d4-a716-446655440000";
const payload = () => ({ version: WIZARD_UPLOAD_SESSION_VERSION, userId: "owner", clientId: "client", platform: "META" as const,
  colMap: {}, headers: [], rows: [{ spend: "10" }], fileHash: "source-hash", createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60000).toISOString() });
beforeEach(() => { vi.clearAllMocks(); m.save.mockResolvedValue(undefined); m.remove.mockResolvedValue(undefined); });

it("reads the source only once per request for preview and generation, keeping source rows immutable", async () => {
  m.read.mockResolvedValue(JSON.stringify(payload()));
  const source = (await loadWizardUploadSession("owner", "client", id))!;
  const loaded = wizardUploadSource(id, source)!;
  expect(JSON.stringify(source)).not.toContain('"raw"');
  source.rows[0].spend = "9999";
  const report = { cover: { accountName: "Synthetic" } } as ReportData;
  await saveWizardPreviewReportCache({ userId: "owner", clientId: "client", sessionId: id, fingerprint: "config", reportData: report, sourceSession: loaded });
  expect(m.read).toHaveBeenCalledTimes(1);
  const saved = m.save.mock.calls[0][3];
  expect(JSON.parse(saved).rows[0].spend).toBe("10");
  m.read.mockResolvedValue(saved);
  const nextRequest = (await loadWizardUploadSession("owner", "client", id))!;
  expect(await loadWizardPreviewReportCache("owner", "client", id, "config", wizardUploadSource(id, nextRequest))).toMatchObject({ reportData: report });
  expect(m.read).toHaveBeenCalledTimes(2);
  expect(await loadWizardPreviewReportCache("owner", "client", id, "changed-config", wizardUploadSource(id, nextRequest))).toBeNull();
  expect(m.read).toHaveBeenCalledTimes(2);
});

it.each([{ userId: "another-owner" }, { clientId: "another-client" }, { version: 999 }, { expiresAt: "2000-01-01T00:00:00Z" }])("rejects an invalid preloaded source before reading or writing report data: %j", async invalid => {
  const sourceSession = { id, raw: JSON.stringify({ ...payload(), previewCache: { fingerprint: "config", reportData: {} }, ...invalid }) };
  expect(await loadWizardPreviewReportCache("owner", "client", id, "config", sourceSession)).toBeNull();
  await saveWizardPreviewReportCache({ userId: "owner", clientId: "client", sessionId: id, fingerprint: "config", reportData: {} as ReportData, sourceSession });
  expect(m.read).not.toHaveBeenCalled();
  expect(m.save).not.toHaveBeenCalled();
});

it("binds the source to its exact session ID and never serves deleted sources from a global cache", async () => {
  const sourceSession = { id: "different-upload", raw: JSON.stringify(payload()) };
  await expect(loadWizardPreviewReportCache("owner", "client", id, "config", sourceSession)).rejects.toThrow("does not match");
  m.read.mockResolvedValueOnce(JSON.stringify(payload())).mockResolvedValueOnce(null);
  expect(await loadWizardUploadSession("owner", "client", id)).not.toBeNull();
  expect(await loadWizardUploadSession("owner", "client", id)).toBeNull();
  expect(m.read).toHaveBeenCalledTimes(2);
});
