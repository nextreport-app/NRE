import type {MetaReportSelection} from "./meta-report-content/selection";
/**
 * Parsed CSV cache for the report upload wizard — avoids re-parsing the same
 * file on metrics, preview (N×), and generate after analyze succeeds.
 */

import { createHash, randomUUID } from "node:crypto";
import type { Platform } from "./google-columns";
import type { ColumnMap, NreRow } from "./columns";
import {
  deleteWizardUploadSessionBlob,
  readWizardUploadSessionBlob,
  saveWizardUploadSessionBlob,
} from "@/lib/storage";
import type { MetaCampaignPeriodReachMaps } from "./campaign-period-reach-maps";

export const WIZARD_UPLOAD_SESSION_VERSION = 1 as const;
export const WIZARD_UPLOAD_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const sourceText = Symbol("wizard-upload-source-text");
export type WizardSourceSession = { id: string; raw: string };

/** Keep the immutable source within this request, without serializing it or caching it across requests. */
export function wizardUploadSource(sessionId: string, payload: WizardUploadSessionPayload): WizardSourceSession | undefined {
  const raw = (payload as WizardUploadSessionPayload & { [sourceText]?: string })[sourceText];
  return raw === undefined ? undefined : { id: sessionId, raw };
}

export interface WizardUploadSessionPayload {
  version: typeof WIZARD_UPLOAD_SESSION_VERSION;
  userId: string;
  clientId: string;
  platform: Platform;
  colMap: ColumnMap;
  rows: NreRow[];
  headers: string[];
  fileHash: string;
  createdAt: string;
  expiresAt: string;
  /** Meta campaign-level period reach from API sync (optional). */
  metaCampaignPeriodReach?: MetaCampaignPeriodReachMaps;
  metaAdAccountId?: string;
  /** Custom conversion id → Result type label from Meta Graph (optional). */
  metaCustomConversionResultTypes?: Record<string, string>;
  reportSelection?: MetaReportSelection;
  metaReportContent?: import("./meta-report-content/types").MetaReportContent;
}

export interface WizardParsedMtd {
  colMap: ColumnMap;
  rows: NreRow[];
  headers: string[];
  platform: Platform;
  reportSelection?: MetaReportSelection;
  metaReportContent?: import("./meta-report-content/types").MetaReportContent;
}

export function hashUploadBuffer(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export function isWizardUploadSessionExpired(payload: WizardUploadSessionPayload, now = Date.now()): boolean {
  const expires = Date.parse(payload.expiresAt);
  return !Number.isFinite(expires) || expires <= now;
}

export function assertWizardUploadSessionOwnership(
  payload: WizardUploadSessionPayload,
  userId: string,
  clientId: string,
): void {
  if (payload.userId !== userId || payload.clientId !== clientId) {
    throw new Error("Upload session does not belong to this client.");
  }
  if (payload.version !== WIZARD_UPLOAD_SESSION_VERSION) {
    throw new Error("Unsupported upload session version.");
  }
}

export async function saveWizardUploadSession(input: {
  userId: string;
  clientId: string;
  platform: Platform;
  colMap: ColumnMap;
  rows: NreRow[];
  headers: string[];
  fileHash: string;
  metaCampaignPeriodReach?: MetaCampaignPeriodReachMaps;
  metaAdAccountId?: string;
  metaCustomConversionResultTypes?: Record<string, string>;
  reportSelection?: MetaReportSelection;
  metaReportContent?: import("./meta-report-content/types").MetaReportContent;
}): Promise<string> {
  const sessionId = randomUUID();
  const now = Date.now();
  const payload: WizardUploadSessionPayload = {
    version: WIZARD_UPLOAD_SESSION_VERSION,
    userId: input.userId,
    clientId: input.clientId,
    platform: input.platform,
    colMap: input.colMap,
    rows: input.rows,
    headers: input.headers,
    fileHash: input.fileHash,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + WIZARD_UPLOAD_SESSION_TTL_MS).toISOString(),
    ...(input.reportSelection ? {reportSelection:input.reportSelection} : {}),
    ...(input.metaReportContent ? {metaReportContent:input.metaReportContent} : {}),
    ...(input.metaCampaignPeriodReach ? { metaCampaignPeriodReach: input.metaCampaignPeriodReach } : {}),
    ...(input.metaAdAccountId ? { metaAdAccountId: input.metaAdAccountId } : {}),
    ...(input.metaCustomConversionResultTypes
      ? { metaCustomConversionResultTypes: input.metaCustomConversionResultTypes }
      : {}),
  };
  await saveWizardUploadSessionBlob(input.userId, input.clientId, sessionId, JSON.stringify(payload));
  return sessionId;
}

export async function loadWizardUploadSession(
  userId: string,
  clientId: string,
  sessionId: string,
): Promise<WizardUploadSessionPayload | null> {
  const raw = await readWizardUploadSessionBlob(userId, clientId, sessionId);
  if (!raw) return null;
  let payload: WizardUploadSessionPayload;
  try {
    payload = JSON.parse(raw) as WizardUploadSessionPayload;
  } catch {
    return null;
  }
  assertWizardUploadSessionOwnership(payload, userId, clientId);
  if (isWizardUploadSessionExpired(payload)) {
    await deleteWizardUploadSessionBlob(userId, clientId, sessionId).catch(() => {});
    return null;
  }
  Object.defineProperty(payload, sourceText, { value: raw });
  return payload;
}

export async function deleteWizardUploadSession(userId: string, clientId: string, sessionId: string): Promise<void> {
  await deleteWizardUploadSessionBlob(userId, clientId, sessionId);
}

/** Keep API evidence available for its existing 24h TTL; cron reclaims stale blobs. */
export async function releaseWizardUploadSession(userId: string, clientId: string, sessionId: string): Promise<void> {
  const source = await loadWizardUploadSession(userId, clientId, sessionId);
  if (!source || (source.platform === "META" && source.metaAdAccountId)) return;
  await deleteWizardUploadSession(userId, clientId, sessionId);
}
