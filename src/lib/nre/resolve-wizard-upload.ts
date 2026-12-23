import { metaReportSelectionSchema } from "./meta-report-content/selection";
import type { WizardSourceSession } from "./wizard-preview-cache";
/**
 * Shared MTD CSV resolution for wizard routes — file upload or cached session.
 */

import { fileFromFormData } from "@/lib/http-file";
import { detectPlatform, type Platform } from "./google-columns";
import { parseUploadedFileHeadersAndRows } from "./parse-file";
import { parseMtdCsvForAdPlatform, parseMtdRowsForAdPlatform } from "./tiktok-columns";
import { validateMtdDailyCsv } from "./validate";
import {
  hashUploadBuffer,
  loadWizardUploadSession,
  wizardUploadSource,
  type WizardParsedMtd,
} from "./wizard-upload-session";
import {
  parseJsonFormField,
  platformSchema,
  reportTypeSchema,
  uploadSessionIdSchema,
} from "@/lib/validators/report-wizard";

export interface WizardUploadContext {
  userId: string;
  clientId: string;
}

export interface ResolvedWizardMtd {
  parsed: WizardParsedMtd;
  sourceSession?: WizardSourceSession;
  uploadSessionId?: string;
  fromCache: boolean;
  /** Present when the request included a fresh file upload (analyze save path). */
  fileHash?: string;
  metaCampaignPeriodReach?: import("./meta-api-sync/fetch-campaign-period-reach").MetaCampaignPeriodReachMaps;
  metaAdAccountId?: string;
  metaCustomConversionResultTypes?: Record<string, string>;
}

type ResolveFailure = {
  ok: false;
  status: number;
  body: Record<string, unknown>;
};

type ResolveSuccess = { ok: true; data: ResolvedWizardMtd };

export async function resolveWizardMtdFromFormData(
  formData: FormData | null,
  ctx: WizardUploadContext,
): Promise<ResolveSuccess | ResolveFailure> {
  if (!formData) {
    return {
      ok: false,
      status: 400,
      body: { error: "Request body is required." },
    };
  }

  const reportType = parseJsonFormField(
    formData,
    "reportType",
    reportTypeSchema,
  );
  const uploadSessionId = parseJsonFormField(
    formData,
    "uploadSessionId",
    uploadSessionIdSchema,
  );
  if (uploadSessionId) {
    const session = await loadWizardUploadSession(
      ctx.userId,
      ctx.clientId,
      uploadSessionId,
    );
    if (!session) {
      return {
        ok: false,
        status: 400,
        body: {
          error:
            "Upload session expired or not found. Please re-analyze your file.",
          uploadSessionExpired: true,
        },
      };
    }
    const requestedSelection = parseJsonFormField(
      formData,
      "reportSelection",
      metaReportSelectionSchema,
    );
    if (
      formData.has("reportSelection") &&
      (!requestedSelection ||
        JSON.stringify(requestedSelection) !==
          JSON.stringify(session.reportSelection))
    )
      return {
        ok: false,
        status: 400,
        body: {
          error:
            "The report choice changed. Return to Import and import the selected report data.",
        },
      };
    if (session.reportSelection && !formData.has("reportSelection"))
      formData.set("reportSelection", JSON.stringify(session.reportSelection));
    const validation = validateMtdDailyCsv(
      session.colMap,
      session.rows,
      undefined,
      session.headers,
      session.platform,
      undefined,
      reportType,
    );
    if (!validation.valid)
      return {
        ok: false,
        status: 400,
        body: {
          valid: false,
          errors: validation.errors,
          warnings: validation.warnings,
          error:
            "This cached upload no longer passes source validation. Please correct the export and analyze it again.",
        },
      };
    return {
      ok: true,
      data: {
        parsed: {
          colMap: session.colMap,
          rows: session.rows,
          headers: session.headers,
          platform: session.platform,
          metaReportContent: session.metaReportContent,
          reportSelection: session.reportSelection,
        },
        uploadSessionId,
        sourceSession: wizardUploadSource(uploadSessionId, session),
        fromCache: true,
        fileHash: session.fileHash,
        metaCampaignPeriodReach: session.metaCampaignPeriodReach,
        metaAdAccountId: session.metaAdAccountId,
        metaCustomConversionResultTypes:
          session.metaCustomConversionResultTypes,
      },
    };
  }

  if (formData.has("reportSelection"))
    return {
      ok: false,
      status: 400,
      body: { error: "Import and analyze the selected report data first." },
    };
  const mtdDailyBuffer = await fileFromFormData(formData, "mtdDailyCsv");
  if (!mtdDailyBuffer || mtdDailyBuffer.length === 0) {
    return {
      ok: false,
      status: 400,
      body: { error: "MTD Daily CSV or uploadSessionId is required." },
    };
  }

  const source = parseUploadedFileHeadersAndRows(
    mtdDailyBuffer,
    "MTD Daily CSV",
  );
  const { headers } = source;
  const platformOverride = parseJsonFormField(
    formData,
    "platform",
    platformSchema,
  );
  const platform: Platform = platformOverride ?? detectPlatform(headers);
  const mtdParsed = parseMtdRowsForAdPlatform(source, platform);
  const validation = validateMtdDailyCsv(
    mtdParsed.colMap,
    mtdParsed.rows,
    undefined,
    mtdParsed.headers,
    platform,
    undefined,
    reportType,
  );
  if (!validation.valid) {
    return {
      ok: false,
      status: 200,
      body: {
        valid: false,
        errors: validation.errors,
        warnings: validation.warnings,
        noCampaignData: validation.noCampaignData,
      },
    };
  }

  return {
    ok: true,
    data: {
      parsed: {
        colMap: mtdParsed.colMap,
        rows: mtdParsed.rows,
        headers: mtdParsed.headers,
        platform,
      },
      fromCache: false,
      fileHash: hashUploadBuffer(mtdDailyBuffer),
    },
  };
}

/** Analyze-only — always parses the uploaded file and returns buffer hash for session save. */
export async function parseWizardMtdUpload(
  formData: FormData,
  platform: Platform,
  buffer: Buffer,
): Promise<WizardParsedMtd> {
  const mtdParsed = parseMtdCsvForAdPlatform(buffer, platform);
  return {
    colMap: mtdParsed.colMap,
    rows: mtdParsed.rows,
    headers: mtdParsed.headers,
    platform,
  };
}
