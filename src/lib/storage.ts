/**
 * File storage abstraction for generated report .pptx files.
 *
 * Always uses Vercel Blob — no local-disk fallback. Vercel's serverless
 * functions have an ephemeral, per-invocation filesystem: there is no
 * writable directory that survives from the "generate" request to a later
 * "download" request. Requires BLOB_READ_WRITE_TOKEN — set this locally too
 * (e.g. `vercel env pull .env` after connecting Blob storage to the project)
 * if running report generation outside Vercel.
 *
 * Stored with `access: 'private'` (this project's Blob store is configured
 * private-only — `access: 'public'` is rejected outright). Reads go through
 * the SDK's `get()`, which authenticates with BLOB_READ_WRITE_TOKEN
 * server-side and returns the content directly — no signed/presigned URL is
 * generated or handed to the browser at any point. That's a deliberately
 * tighter fit than presigned URLs here: the download route
 * (/api/reports/[id]/download) is already the sole authenticated entry
 * point and streams the file itself, so there's no untrusted client that
 * would ever need a presigned URL to fetch directly from Blob's CDN.
 */

import { randomUUID } from "node:crypto";
import { put, del, get, issueSignedToken, presignUrl } from "@vercel/blob";
import { contentTypeForLogoFormat, extensionForLogoFormat, type LogoFormat } from "./logo-processing";

export async function saveReportFile(reportId: string, buffer: Buffer): Promise<string> {
  const blob = await put(`reports/${reportId}/${randomUUID()}.pptx`, buffer, {
    allowOverwrite: false,
    access: "private",
    addRandomSuffix: false,
    contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
  return blob.url;
}

export async function readReportFile(url: string, maxBytes?:number): Promise<Buffer> {
  const result = await get(url, { access: "private" });
  if (!result || result.statusCode !== 200) {
    throw new Error("Report file not found in storage.");
  }
  if(maxBytes!==undefined){
    const reader=result.stream.getReader(),chunks:Buffer[]=[];let size=0;
    try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>maxBytes){await reader.cancel();throw Error("Report file exceeds allowed size.");}chunks.push(Buffer.from(next.value));}return Buffer.concat(chunks,size);}finally{reader.releaseLock();}
  }
  return Buffer.from(await new Response(result.stream).arrayBuffer());
}

export async function deleteReportFile(url: string): Promise<void> {
  await del(url).catch(() => {});
}

// ─────────────────────────── Client logo ────────────────────────────────
// Same private-store pattern as report files above. Logos are stored
// UNMODIFIED in their original uploaded format (see logo-processing.ts for
// why — no server-side re-encoding), so the blob key's extension varies
// per upload. A re-upload in a different format lands at a different key
// (addRandomSuffix: false keeps each format's key stable/idempotent) — the
// other 3 possible-format keys are deleted best-effort so switching formats
// doesn't accumulate an orphaned blob under the old extension.

const LOGO_FORMATS: LogoFormat[] = ["png", "jpeg", "webp", "svg"];

export async function saveAgencyLogo(
  userId: string,
  buffer: Buffer,
  format: LogoFormat,
): Promise<string> {
  // Published report JSON retains this private URL. Every upload is a new
  // immutable revision; profile replacement/removal must not delete old versions.
  const key = `logos/agency-${userId}/${randomUUID()}.${extensionForLogoFormat(format)}`;
  const blob = await put(key, buffer, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: false,
    contentType: contentTypeForLogoFormat(format),
  });
  return blob.url;
}

export async function saveClientLogo(clientId: string, buffer: Buffer, format: LogoFormat): Promise<string> {
  const keyPrefix = `logos/client-${clientId}`;
  const ext = extensionForLogoFormat(format);
  const blob = await put(`${keyPrefix}.${ext}`, buffer, {
    access: "private",
    addRandomSuffix: false,
    contentType: contentTypeForLogoFormat(format),
  });
  await Promise.all(
    LOGO_FORMATS.filter((f) => f !== format).map((f) =>
      deleteLogoFile(`${keyPrefix}.${extensionForLogoFormat(f)}`).catch(() => {}),
    ),
  );
  return blob.url;
}

export async function readLogoFile(url: string): Promise<Buffer> {
  const result = await get(url, { access: "private" });
  if (!result || result.statusCode !== 200) {
    throw new Error("Logo file not found in storage.");
  }
  return Buffer.from(await new Response(result.stream).arrayBuffer());
}

export async function deleteLogoFile(url: string): Promise<void> {
  await del(url).catch(() => {});
}

// ─────────────────────── Previous Month Data ─────────────────────────────
// Uploaded once per client (client detail page) and reused automatically
// for every report generated that month, instead of the old "Period CSV"
// upload that had to be re-attached to every single report request — see
// prisma/schema.prisma's Client.previousMonthDataUrl. Stored unmodified in
// its original uploaded format (CSV/TSV/Excel), same as the logo above,
// but keyed by the ORIGINAL FILENAME rather than a fixed name: only two
// new Client columns were added for this feature (previousMonthDataUrl,
// previousMonthDataUpdatedAt), not a third for the filename, so the name
// the user actually uploaded is recovered from the Blob URL's own path
// (previousMonthDataFileName below) rather than stored separately.
//
// Because the key includes the filename, re-uploading the same filename
// overwrites the existing blob in place (allowOverwrite: true). A upload
// under a different filename leaves the old blob orphaned until the caller
// deletes the client's previous previousMonthDataUrl after saving the new one.

function sanitizeFileNameForBlobKey(fileName: string): string {
  const base = fileName.split(/[/\\]/).pop() || "file";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-150);
  return cleaned || "file";
}

export async function savePreviousMonthDataFile(
  clientId: string,
  buffer: Buffer,
  originalFileName: string,
  contentType: string,
): Promise<string> {
  const safeName = sanitizeFileNameForBlobKey(originalFileName);
  const blob = await put(`previous-month-data/${clientId}/${safeName}`, buffer, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType,
  });
  return blob.url;
}

export async function readPreviousMonthDataFile(url: string): Promise<Buffer> {
  const result = await get(url, { access: "private" });
  if (!result || result.statusCode !== 200) {
    throw new Error("Previous month data file not found in storage.");
  }
  return Buffer.from(await new Response(result.stream).arrayBuffer());
}

export async function deletePreviousMonthDataFile(url: string): Promise<void> {
  await del(url).catch(() => {});
}

// ─────────────────────── Support ticket attachments ──────────────────────

function sanitizeSupportFileName(fileName: string): string {
  const base = fileName.split(/[/\\]/).pop() || "file";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-150);
  return cleaned || "file";
}

export async function saveSupportTicketAttachment(
  ticketId: string,
  buffer: Buffer,
  originalFileName: string,
  contentType: string,
): Promise<string> {
  const safeName = sanitizeSupportFileName(originalFileName);
  const blob = await put(`support-tickets/${ticketId}/${safeName}`, buffer, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType,
  });
  return blob.url;
}

/** Time-limited GET link for support emails — raw private blob URLs return Forbidden in a browser. */
export async function presignedPrivateBlobGetUrl(
  blobUrl: string,
  validForMs = 7 * 24 * 60 * 60 * 1000,
): Promise<string> {
  const pathname = decodeURIComponent(new URL(blobUrl).pathname.replace(/^\//, ""));
  const validUntil = Date.now() + validForMs;
  const token = await issueSignedToken({
    pathname,
    operations: ["get"],
    validUntil,
  });
  const { presignedUrl } = await presignUrl(token, {
    operation: "get",
    pathname,
    access: "private",
    validUntil,
  });
  return presignedUrl;
}

/** Recovers the originally-uploaded filename from a Previous Month Data Blob URL's own path — see this section's header for why there's no separate filename column to read instead. */
export function previousMonthDataFileName(url: string): string {
  const pathname = new URL(url).pathname;
  const last = pathname.split("/").pop() ?? "file";
  return decodeURIComponent(last);
}

// ─────────────────────── Wizard upload sessions ──────────────────────────
// Parsed MTD CSV snapshots — one per successful /analyze. Subsequent wizard
// steps (metrics, preview, generate) load by uploadSessionId instead of
// re-parsing the same file on every request.

function wizardUploadSessionPathname(userId: string, clientId: string, sessionId: string): string {
  return `wizard-upload-sessions/${userId}/${clientId}/${sessionId}.json`;
}

export async function saveWizardUploadSessionBlob(
  userId: string,
  clientId: string,
  sessionId: string,
  json: string,
): Promise<void> {
  await put(wizardUploadSessionPathname(userId, clientId, sessionId), json, {
    access: "private",
    addRandomSuffix: false,
    contentType: "application/json",
  });
}

export async function readWizardUploadSessionBlob(
  userId: string,
  clientId: string,
  sessionId: string,
): Promise<string | null> {
  const pathname = wizardUploadSessionPathname(userId, clientId, sessionId);
  try {
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200) return null;
    return await new Response(result.stream).text();
  } catch {
    return null;
  }
}

export async function deleteWizardUploadSessionBlob(
  userId: string,
  clientId: string,
  sessionId: string,
): Promise<void> {
  const pathname = wizardUploadSessionPathname(userId, clientId, sessionId);
  await del(pathname).catch(() => {});
}

// ─────────────────────── Wizard in-progress drafts ───────────────────────
// Cross-session wizard state (step, metrics, preview payload) keyed by user + client.

function wizardDraftPathname(userId: string, clientId: string): string {
  return `wizard-drafts/${userId}/${clientId}.json`;
}

export async function saveWizardDraftBlob(userId: string, clientId: string, json: string): Promise<void> {
  await put(wizardDraftPathname(userId, clientId), json, {
    access: "private",
    addRandomSuffix: false,
    contentType: "application/json",
  });
}

export async function readWizardDraftBlob(userId: string, clientId: string): Promise<string | null> {
  const pathname = wizardDraftPathname(userId, clientId);
  try {
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200) return null;
    return await new Response(result.stream).text();
  } catch {
    return null;
  }
}

export async function deleteWizardDraftBlob(userId: string, clientId: string): Promise<void> {
  const pathname = wizardDraftPathname(userId, clientId);
  await del(pathname).catch(() => {});
}
