import { resolveClientUser, updateResolvedProviderUser, sharedMetaProfileId, clientProviderIsScoped, clientProviderWriteWhere } from "@/lib/client-provider-connections";
import { timezonesEquivalent } from "@/lib/timezone-equivalence";
import {metaReportSelectionSchema} from "@/lib/nre/meta-report-content/selection";
import { metaClientAccountStatus, normalizeMetaAccountId } from "@/lib/meta-client-account";
import { metaApiCsvTransport } from "@/lib/meta-api-csv-transport";
import { metaApiImportRange } from "@/lib/nre/meta-api-import-range";
import { dateSelectionSchema, comparisonPeriodSchema, reportTypeSchema } from "@/lib/validators/report-wizard";
import { decryptMetaToken, encryptMetaToken, isEncryptedMetaToken } from "@/lib/meta-token-storage";
import { enforceWizardLimits } from "@/lib/usage-rate-limit";
import { requireActiveSubscription } from "@/lib/subscription-guard";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { ensureFreshMetaAccessToken, fetchMetaAdAccountMetadata, MetaInsightsFetchError, formatMetaInsightsErrorMessage } from "@/lib/meta-api";
import { refreshGoogleAdsAccessToken } from "@/lib/google-ads-api";
import { ensureFreshTikTokAccessToken } from "@/lib/tiktok-api";
import { fetchMetaReportCsv } from "@/lib/nre/meta-api-sync";
import {
  maybeSyncPreviousMonthDataFromGoogleApi,
  maybeSyncPreviousMonthDataFromTikTokApi,
} from "@/lib/nre/sync-previous-month-from-api";
import { fetchGoogleReportCsv } from "@/lib/nre/fetch-google-report-rows";
import { fetchTikTokReportCsv } from "@/lib/nre/fetch-tiktok-report-rows";
import {
  loadPreviousMonthDataCampaigns,
  parsePreviousMonthSelectedCampaigns,
} from "@/lib/nre/previous-month-data";
import { platformSchema } from "@/lib/validators/report-wizard";
import { isAdPlatformApiSyncEnabled } from "@/lib/ad-platform-api-sync";

/** Meta insights: multiple paginated ad-set chunks — align with generate-report (300s). */
export const maxDuration = 300;

const syncApiBodySchema = z.object({
  platform: platformSchema,
  reportSelection: metaReportSelectionSchema.optional(),
  reportType: reportTypeSchema.optional(),
  anchorToSelection: z.boolean().optional(),
  dateSelection: dateSelectionSchema.optional(),
  comparisonPeriodA: comparisonPeriodSchema.optional(),
  comparisonPeriodB: comparisonPeriodSchema.optional(),
  historicalMonthCount: z.number().int().min(1).max(12).optional(),
  confirmedMetaAdAccountId: z.string().trim().regex(/^(act_)?\d+$/).optional(),
  metaProfileId: z.string().trim().max(120).optional(),
  metaAdAccountId: z.string().trim().regex(/^(act_)?\d+$/).optional(),
  googleCustomerId: z.string().trim().min(1).optional(),
  tiktokAdvertiserId: z.string().trim().min(1).optional(),
  /** Ads Manager CSV — when provided, Result columns are taken from this export (API refreshes delivery metrics). */
  referenceManualCsvText: z.string().max(6_000_000).optional(),
});

async function previousMonthPayloadFromClient(client: {
  previousMonthDataUrl: string | null;
  previousMonthDataUpdatedAt: Date | null;
  previousMonthSelectedCampaigns: string | null;
}) {
  if (!client.previousMonthDataUrl) {
    return {
      hasPreviousMonthData: false,
      previousMonthSynced: false,
      previousMonthCampaigns: [] as string[],
      previousMonthSelectedCampaigns: null as string[] | null,
      previousMonthUpdatedAt: null as string | null,
    };
  }

  let campaigns: string[] = [];
  try {
    campaigns = await loadPreviousMonthDataCampaigns(client.previousMonthDataUrl);
  } catch {
    campaigns = [];
  }
  const selected =
    parsePreviousMonthSelectedCampaigns(client.previousMonthSelectedCampaigns) ?? campaigns;

  return {
    hasPreviousMonthData: true,
    previousMonthSynced: false,
    previousMonthCampaigns: campaigns,
    previousMonthSelectedCampaigns: selected,
    previousMonthUpdatedAt: client.previousMonthDataUpdatedAt?.toISOString() ?? null,
  };
}

/**
 * Fetches campaign data from Meta Marketing API or Google Ads API and returns
 * CSV text the wizard can treat like a manual upload — same NRE pipeline from
 * there on.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isAdPlatformApiSyncEnabled()) {
    return NextResponse.json(
      {
        error:
          "Automatic ad platform import is disabled. Upload your CSV export from Ads Manager in the report wizard.",
      },
      { status: 410 },
    );
  }

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const subscriptionGuard = await requireActiveSubscription(session.user.id);
  if (subscriptionGuard) return subscriptionGuard;
  const throttle = await enforceWizardLimits(session.user.id, "upload");
  if (throttle) return throttle;

  try {
    const { id } = await params;
    const client = await prisma.client.findUnique({ where: { id } });
    if (!client || client.userId !== session.user.id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    const parsed = syncApiBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request", details: parsed.error.flatten() }, { status: 400 });
    }

    const { platform, metaAdAccountId, googleCustomerId, tiktokAdvertiserId, referenceManualCsvText } =
      parsed.data;

    if (platform === "META" && metaAdAccountId) {
      const status = metaClientAccountStatus(client.metaAdAccountId, metaAdAccountId);
      if (status === "mismatch" && normalizeMetaAccountId(parsed.data.confirmedMetaAdAccountId) !== normalizeMetaAccountId(metaAdAccountId)) {
        return NextResponse.json({
          error: "This ad account differs from the account linked to this client. Review and confirm it on Import before syncing.",
          accountConfirmationRequired: true,
          linkedMetaAdAccountId: client.metaAdAccountId ?? null,
          linkedMetaAdAccountName: client.metaAdAccountName ?? null,
        }, { status: 409 });
      }
    }

    const user = await resolveClientUser(await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        metaAdsEnabled: true,
        metaAccessToken: true,
        metaTokenExpiresAt: true,
        googleAdsRefreshToken: true,
        googleAdsAccessToken: true,
        tiktokAdsEnabled: true,
        tiktokAccessToken: true,
        tiktokRefreshToken: true,
        tiktokTokenExpiresAt: true,
      },
    }), client);

    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    if (platform !== "META") return NextResponse.json({ error: "API reporting is currently available for Meta Ads only." }, { status: 400 });
    if (platform === "META") {
      if (!metaAdAccountId) {
        return NextResponse.json({ error: "metaAdAccountId is required for Meta sync" }, { status: 400 });
      }
      if (!user.metaAdsEnabled || !user.metaAccessToken) {
        return NextResponse.json({ error: "Meta Ads is not connected" }, { status: 400 });
      }

      const effectiveProfile =
        sharedMetaProfileId(user) ??
        (clientProviderIsScoped(user, "meta") ? "client" : "default");
      if (
        parsed.data.metaProfileId &&
        parsed.data.metaProfileId !== effectiveProfile
      )
        return NextResponse.json(
          {
            error: "The Facebook profile changed. Choose its ad account again.",
            metaProfileChanged: true,
          },
          { status: 409 },
        );
      const fresh = await ensureFreshMetaAccessToken({
        accessToken: decryptMetaToken(user.metaAccessToken),
        tokenExpiresAt: user.metaTokenExpiresAt,
      });

      if (fresh.refreshed || !isEncryptedMetaToken(user.metaAccessToken)) {
        await updateResolvedProviderUser({
          where: { id: session.user.id },
          data: { metaAccessToken: encryptMetaToken(fresh.accessToken), metaTokenExpiresAt: fresh.tokenExpiresAt },
        }, user);
      }

      const account = await fetchMetaAdAccountMetadata(fresh.accessToken, metaAdAccountId);
      let range;
      try { range = metaApiImportRange({ ...parsed.data, includePreviousMonthComparison: !parsed.data.reportType || parsed.data.reportType === "WEEKLY" }, new Date(), account.timezone_name); }
      catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Choose valid report dates." }, { status: 400 }); }
      if (referenceManualCsvText?.trim()) return NextResponse.json({ error: "Use Manual CSV mode for a reference export. API testing does not replace API results with CSV values." }, { status: 400 });
      const result = await fetchMetaReportCsv({
        accessToken: fresh.accessToken, adAccountId: metaAdAccountId,
        timezone: account.timezone_name, currency: account.currency,
        ...range, requireDirectResultEvidence: true,
      });
      if (
        sharedMetaProfileId(user) &&
        !(await prisma.client.findFirst({
          where: {
            id: client.id,
            userId: session.user.id,
            ...clientProviderWriteWhere(user, "meta"),
          },
          select: { id: true },
        }))
      )
        return NextResponse.json(
          {
            error:
              "The Facebook profile changed during import. Choose it again.",
            metaProfileChanged: true,
          },
          { status: 409 },
        );
      // Report generation reads the client timezone, so keep it aligned with
      // the account calendar used for this import (including relative presets).
      if (!timezonesEquivalent(client.timezone, account.timezone_name)) {
        if (sharedMetaProfileId(user)) {
          const updated = await prisma.client.updateMany({
            where: {
              id: client.id,
              userId: session.user.id,
              ...clientProviderWriteWhere(user, "meta"),
            },
            data: { timezone: account.timezone_name },
          });
          if (!updated.count)
            return NextResponse.json(
              {
                error:
                  "The Facebook profile changed during import. Choose it again.",
                metaProfileChanged: true,
              },
              { status: 409 },
            );
        } else
          await prisma.client.update({
            where: { id: client.id },
            data: { timezone: account.timezone_name },
          });
      }
      // Remember the first successful nonempty import as this client's baseline.
      // Acknowledging a mismatch permits one report, never silent relinking.
      let linkedMetaAdAccountId = client.metaAdAccountId ?? null;
      let linkedMetaAdAccountName = client.metaAdAccountName ?? null;
      if (!linkedMetaAdAccountId && result.rowCount > 0) {
        const linked = await prisma.client.updateMany({
          where: { id: client.id, userId: session.user.id, metaAdAccountId: null, ...(sharedMetaProfileId(user) ? clientProviderWriteWhere(user, "meta") : {}) },
          data: { metaAdAccountId: normalizeMetaAccountId(metaAdAccountId), metaAdAccountName: account.name ?? null },
        });
        if (!linked.count) {
          return NextResponse.json({ error: "The client’s linked ad account changed while syncing. Reload Import and review the account before retrying." }, { status: 409 });
        }
        linkedMetaAdAccountId = normalizeMetaAccountId(metaAdAccountId);
        linkedMetaAdAccountName = account.name ?? null;
      }
      return NextResponse.json({
        ok: true,
        platform: "META",
        linkedMetaAdAccountId,
        linkedMetaAdAccountName,
        accountCurrency: account.currency,
        accountTimezone: account.timezone_name,
        ...metaApiCsvTransport(result.csvText),
        campaignLabels: result.campaignLabels,
        rowCount: result.rowCount,
        sinceIso: result.sinceIso,
        untilIso: result.untilIso,
        fileName: `meta-api-sync-${result.untilIso}.csv`,
        mergedWithManualReference: false,
        metaSyncDiagnostics: result.diagnostics,
        campaignPeriodReachByName: result.campaignPeriodReachByName,
        campaignPeriodReachMaps: result.campaignPeriodReachMaps,
        hasPreviousMonthData: false,
        previousMonthSynced: false,
      });
    }

    if (platform === "TIKTOK") {
      if (!tiktokAdvertiserId) {
        return NextResponse.json({ error: "tiktokAdvertiserId is required for TikTok sync" }, { status: 400 });
      }
      if (!user.tiktokAdsEnabled || !user.tiktokAccessToken) {
        return NextResponse.json({ error: "TikTok Ads is not connected" }, { status: 400 });
      }

      const fresh = await ensureFreshTikTokAccessToken({
        accessToken: user.tiktokAccessToken,
        refreshToken: user.tiktokRefreshToken,
        tokenExpiresAt: user.tiktokTokenExpiresAt,
      });

      if (fresh.refreshed) {
        await updateResolvedProviderUser({
          where: { id: session.user.id },
          data: {
            tiktokAccessToken: fresh.accessToken,
            tiktokRefreshToken: fresh.refreshToken,
            tiktokTokenExpiresAt: fresh.tokenExpiresAt,
          },
        }, user);
      }

      const result = await fetchTikTokReportCsv({
        accessToken: fresh.accessToken,
        advertiserId: tiktokAdvertiserId,
        timezone: client.timezone,
      });

      const previousMonth = await previousMonthPayloadFromClient(client);
      void maybeSyncPreviousMonthDataFromTikTokApi({
        clientId: client.id,
        accessToken: fresh.accessToken,
        advertiserId: tiktokAdvertiserId,
        timezone: client.timezone,
        previousMonthDataUrl: client.previousMonthDataUrl,
        previousMonthDataUpdatedAt: client.previousMonthDataUpdatedAt,
        previousMonthSelectedCampaigns: client.previousMonthSelectedCampaigns,
      }).catch((err) => {
        console.error("[reports:sync-api] TikTok previous month auto-sync failed:", err);
      });

      return NextResponse.json({
        ok: true,
        platform: "TIKTOK",
        csvText: result.csvText,
        rowCount: result.rowCount,
        sinceIso: result.sinceIso,
        untilIso: result.untilIso,
        fileName: `tiktok-api-sync-${result.untilIso}.csv`,
        ...previousMonth,
      });
    }

    if (!googleCustomerId) {
      return NextResponse.json({ error: "googleCustomerId is required for Google sync" }, { status: 400 });
    }
    if (!user.googleAdsRefreshToken) {
      return NextResponse.json({ error: "Google Ads is not connected" }, { status: 400 });
    }

    let accessToken = user.googleAdsAccessToken ?? "";
    try {
      const refreshed = await refreshGoogleAdsAccessToken(user.googleAdsRefreshToken);
      accessToken = refreshed.access_token;
      await updateResolvedProviderUser({
        where: { id: session.user.id },
        data: { googleAdsAccessToken: accessToken },
      }, user);
    } catch {
      if (!accessToken) throw new Error("Could not obtain Google Ads access token");
    }

    const result = await fetchGoogleReportCsv({
      accessToken,
      customerId: googleCustomerId,
      timezone: client.timezone,
    });

    const previousMonth = await previousMonthPayloadFromClient(client);
    void maybeSyncPreviousMonthDataFromGoogleApi({
      clientId: client.id,
      accessToken,
      customerId: googleCustomerId,
      timezone: client.timezone,
      previousMonthDataUrl: client.previousMonthDataUrl,
      previousMonthDataUpdatedAt: client.previousMonthDataUpdatedAt,
      previousMonthSelectedCampaigns: client.previousMonthSelectedCampaigns,
    }).catch((err) => {
      console.error("[reports:sync-api] Google previous month auto-sync failed:", err);
    });

    return NextResponse.json({
      ok: true,
      platform: "GOOGLE",
      csvText: result.csvText,
      rowCount: result.rowCount,
      sinceIso: result.sinceIso,
      untilIso: result.untilIso,
      fileName: `google-ads-api-sync-${result.untilIso}.csv`,
      ...previousMonth,
    });
  } catch (err) {
    if (err instanceof MetaInsightsFetchError) return NextResponse.json({ error: formatMetaInsightsErrorMessage(err.meta) }, { status: 502 });
    return apiErrorResponse(err, "reports:sync-api");
  }
}
