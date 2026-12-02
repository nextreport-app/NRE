/**
 * Loads a client's persisted Previous Month Data upload (see
 * prisma/schema.prisma's Client.previousMonthDataUrl and
 * components/previous-month-data-upload.tsx) for use as the Combined
 * Total table's Period row — the replacement for the old per-report
 * "Period CSV" upload, which had to be re-attached to every single report
 * request instead of being remembered per client. Shared by both the
 * report-preview and report-generate routes so the two can never parse it
 * differently.
 */

import { apiQueryCoverage } from "./api-query-coverage";
import { readPreviousMonthDataFile } from "@/lib/storage";
import { parseUploadedFile } from "./parse-file";
import { extractCampaignSpend, extractSpendingCampaignNames, filterRowsByCampaigns } from "./campaigns";
import { resolvePreviousMonthUiSelection } from "./merge-previous-month-selection";
import type { NreRow } from "./columns";

/**
 * Part 1 — filters the Period row's own rows down to
 * Client.previousMonthSelectedCampaigns before report-data.ts ever
 * aggregates them, the same never-reaches-the-engine guarantee
 * filterRowsByCampaigns already gives the MTD Daily CSV's own campaign
 * selection. `null` (unset — a client that predates this column, or whose
 * selection was cleared) means "include everything," matching the column's
 * own schema comment.
 */
export async function loadPreviousMonthDataRows(client: {
  previousMonthDataUrl: string | null;
  previousMonthSelectedCampaigns?: string | null;
}): Promise<NreRow[] | undefined> {
  if (!client.previousMonthDataUrl) return undefined;
  const buffer = await readPreviousMonthDataFile(client.previousMonthDataUrl);
  const rows = parseUploadedFile(buffer, "Previous Month Data").rows;
  const savedSelected = parseSelectedCampaigns(client.previousMonthSelectedCampaigns);
  const campaigns = extractSpendingCampaignNames(rows);
  const campaignSpend = extractCampaignSpend(rows);
  const { selectedCampaigns } = resolvePreviousMonthUiSelection(campaigns, campaignSpend, savedSelected);
  return filterRowsByCampaigns(rows, selectedCampaigns);
}

export function parsePreviousMonthSelectedCampaigns(raw: string | null | undefined): string[] | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    const parsed = Array.isArray(value) ? value : value?.selectedCampaigns;
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === "string") : null;
  } catch {
    return null;
  }
}

function parseSelectedCampaigns(raw: string | null | undefined): string[] | null {
  return parsePreviousMonthSelectedCampaigns(raw);
}

/**
 * Raw Previous Month Data rows filtered by the report's campaign selection —
 * used when comparison Period B spans dates outside the primary CSV (e.g.
 * month-vs-month preset with a Last-30-Days export).
 */
export async function loadPreviousMonthDataRowsForCampaigns(
  client: { previousMonthDataUrl: string | null },
  selectedCampaigns: string[] | null,
): Promise<NreRow[] | undefined> {
  if (!client.previousMonthDataUrl) return undefined;
  const buffer = await readPreviousMonthDataFile(client.previousMonthDataUrl);
  const rows = parseUploadedFile(buffer, "Previous Month Data").rows;
  return filterRowsByCampaigns(rows, selectedCampaigns);
}

/** Part 1 — the client page's own server-side re-parse of the stored file, to render the campaign checkbox list's full universe (not just what's currently selected) on every page load, without a second upload. */
export async function loadPreviousMonthDataCampaigns(previousMonthDataUrl: string, timezone?: string): Promise<string[]> {
  const buffer = await readPreviousMonthDataFile(previousMonthDataUrl);
  const rows = parseUploadedFile(buffer, "Previous Month Data").rows;
  const scoped = timezone ? (await import("./previous-month-source")).previousMonthRows(rows, timezone) ?? [] : rows;
  return extractSpendingCampaignNames(scoped);
}

/** Per-campaign previous-month spend — powers low-spend badges on the selection UI. */
export async function loadPreviousMonthDataCampaignSpend(
  previousMonthDataUrl: string,
  timezone?: string,
): Promise<Record<string, number>> {
  const buffer = await readPreviousMonthDataFile(previousMonthDataUrl);
  const rows = parseUploadedFile(buffer, "Previous Month Data").rows;
  const scoped = timezone ? (await import("./previous-month-source")).previousMonthRows(rows, timezone) ?? [] : rows;
  return extractCampaignSpend(scoped);
}

/** Prefer the active import; a stored upload is only a fallback, never an extra sum. */
export async function resolveWeeklyPreviousMonthRows(
  primaryRows: NreRow[],
  client: { previousMonthDataUrl: string | null; previousMonthSelectedCampaigns?: string | null; timezone: string },
  selected: string[] | null | undefined,
  now = new Date(),
): Promise<NreRow[] | undefined> {
  const { previousMonthRows } = await import("./previous-month-source");
  let rows = previousMonthRows(primaryRows, client.timezone, now);
  if (!rows && !apiQueryCoverage(primaryRows) && client.previousMonthDataUrl) {
    const buffer = await readPreviousMonthDataFile(client.previousMonthDataUrl);
    rows = previousMonthRows(parseUploadedFile(buffer, "Previous Month Data").rows, client.timezone, now);
  }
  if (!rows) return undefined;
  return filterRowsByCampaigns(rows, selected ?? parsePreviousMonthSelectedCampaigns(client.previousMonthSelectedCampaigns));
}

/** Campaign universe at the last explicit checkbox edit; legacy arrays have no snapshot. */
export function parsePreviousMonthKnownCampaigns(raw: string | null | undefined): string[] | null {
  try {
    const value = JSON.parse(raw ?? "null");
    return Array.isArray(value?.knownCampaigns) ? value.knownCampaigns.filter((name: unknown): name is string => typeof name === "string") : null;
  } catch { return null; }
}
