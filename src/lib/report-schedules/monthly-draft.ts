import { refreshGa4AccessToken } from "../ga4-api";
import { fetchWebsiteSnapshot } from "../website-dashboard/fetch";
import { parseWebsiteSnapshot } from "../website-dashboard/model";
import { fetchGscSnapshot, gscAccess } from "../search-console/service";
import { GSC_TIMEZONE, parseGscSnapshot, shift } from "../search-console/model";
import {
  buildPerformanceReport,
  type PerformanceReport,
} from "../performance-reports/model";
import {
  composeMonthly,
  type MonthlySource,
} from "../performance-reports/monthly";
import { projectMonthlyTotals } from "../performance-reports/monthly-sources";
import { buildReportBrandingSettings } from "../report-branding";
import { ServiceError } from "../service-error";
import {
  localTimeToUtc,
  periodForOccurrence,
  type ScheduleSettings,
} from "./calendar";
import { monthlyBinding, type MonthlyContext } from "./monthly-config";
import { monthlySourceLabels } from "./monthly-settings";

export type MonthlyRun = {
  settings: ScheduleSettings;
  accountId: string;
  dueAt: Date;
};
export function dataReadyAt(settings: ScheduleSettings, dueAt: Date) {
  const { endIso } = periodForOccurrence(settings, dueAt);
  // Search Console closes three Pacific calendar days behind today. For other
  // sources even UTC−12 must have closed the month. Never shift the requested dates.
  return settings.monthly?.gscSiteUrl
    ? localTimeToUtc(shift(endIso, 3), "00:00", GSC_TIMEZONE)
    : new Date(shift(endIso, 1) + "T12:00:00Z");
}
function check<T>(value: T | null, source: string): T {
  if (!value)
    throw new ServiceError(
      source +
        " returned incomplete or mismatched data. Check the dates and connection.",
      502,
    );
  return value;
}
async function fromGoogle<T>(label: string, load: () => Promise<T>) {
  try {
    return await load();
  } catch (error) {
    if (
      error instanceof ServiceError &&
      [400, 401, 403, 409].includes(error.status)
    )
      throw new ServiceError(
        "Check the " +
          label +
          " connection and reporting dates, then try again.",
        409,
      );
    throw new ServiceError(
      label + " could not load this month. Try again shortly.",
      502,
    );
  }
}

/** Read directly into memory. Do not replace a dashboard's active custom range,
 * create intermediate library reports, or use an older saved report as fallback. */
export async function monthlyDraftData(
  client: MonthlyContext,
  run: MonthlyRun,
  metaTotals: () => Promise<unknown>,
  now = new Date(),
) {
  const { settings, dueAt } = run;
  const selected = settings.monthly;
  if (!selected || monthlyBinding(client, settings) !== run.accountId)
    throw new ServiceError(
      "A source connection changed. Review the sources and save the schedule again.",
      409,
    );
  const period = periodForOccurrence(settings, dueAt);
  if (dataReadyAt(settings, dueAt) > now)
    throw new ServiceError(
      "This month is still being processed. Check again when all reporting days are available.",
      409,
    );
  const labels = monthlySourceLabels(selected);
  const combined = labels.length > 1;
  const parts: MonthlySource[] = [];
  const add = (
    raw: unknown,
    platform: MonthlySource["platform"],
    name: string,
  ) => {
    const piece = check(
      projectMonthlyTotals(raw, period, {
        name,
        platform,
        zone: client.timezone,
        captured: now.toISOString(),
        version: "live",
        reportType: platform === "META" ? "MONTHLY" : "WEBSITE",
      }),
      name,
    );
    if (platform === "META")
      piece.property = "All campaigns in the connected Meta Ads account";
    parts.push(piece);
  };
  const google: PerformanceReport[] = [];
  if (selected.ga4PropertyId) {
    const property = selected.ga4PropertyId;
    const raw = await fromGoogle("Google Analytics 4", async () => {
      const fresh = await refreshGa4AccessToken(client.user.ga4RefreshToken!);
      return fetchWebsiteSnapshot(fresh.access_token, property, period, now);
    });
    const snapshot = check(
      parseWebsiteSnapshot(JSON.stringify(raw), property, period),
      "GA4",
    );
    if (snapshot.empty)
      throw new ServiceError(
        "GA4 returned no activity for this month. Check the property and dates.",
      );
    google.push(
      buildPerformanceReport(
        snapshot,
        "ga4",
        client.accountName,
        combined
          ? ["overview"]
          : ["overview", "trend", "channels", "pages", "devices", "countries"],
      ),
    );
  }
  if (selected.gscSiteUrl) {
    const site = selected.gscSiteUrl;
    const raw = await fromGoogle("Search Console", async () =>
      fetchGscSnapshot(await gscAccess(client.user), site, period, now),
    );
    const snapshot = check(
      parseGscSnapshot(JSON.stringify(raw), site),
      "Search Console",
    );
    if (
      snapshot.currentPeriod.startIso !== period.startIso ||
      snapshot.currentPeriod.endIso !== period.endIso
    )
      throw new ServiceError(
        "Search Console returned a different month. Check the reporting dates.",
        409,
      );
    if (snapshot.empty)
      throw new ServiceError(
        "Search Console returned no impressions for this month. Check the site and dates.",
      );
    google.push(
      buildPerformanceReport(
        snapshot,
        "search-console",
        client.accountName,
        combined
          ? ["overview"]
          : ["overview", "trend", "pages", "devices", "countries"],
      ),
    );
  }
  if (selected.metaAdAccountId) add(await metaTotals(), "META", "Meta Ads");
  for (const report of google)
    add(
      report,
      report.source === "ga4" ? "GA4" : "SEARCH_CONSOLE",
      report.source === "ga4" ? "Google Analytics 4" : "Search Console",
    );
  if (parts.length !== labels.length)
    throw new ServiceError(
      "Every selected source must have data for the reporting month.",
      409,
    );
  const data = combined
    ? composeMonthly(client, period, parts, {
        finding: "",
        recommendation: "",
        nextStep: "",
      })
    : google[0];
  data.reportBranding = buildReportBrandingSettings(client.user);
  return { data, period, parts };
}
