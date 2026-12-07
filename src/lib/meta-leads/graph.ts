import { createHmac } from "node:crypto";
import { metaApiVersion } from "../meta-api";
import { ServiceError } from "../service-error";
import type { LeadCampaign, LeadForm, LeadPage, LeadRecord } from "./model";
import { MAX_EXPORT_LEADS } from "./model";
import { MissingLeadPermissionsError } from "./access";
import { META_LEAD_SCOPES } from "./config";
export class LeadGraphError extends ServiceError {
  constructor(kind: "permission" | "expired" | "rate" | "unavailable") {
    super(
      kind === "permission"
        ? "Meta denied lead access. Enable the requested permissions and verify Page lead access in Meta Business Settings / Leads Access. App Review approval may be required."
        : kind === "expired"
          ? "Reconnect Meta to renew lead access."
          : kind === "rate"
            ? "Meta is limiting lead requests. Wait a minute and retry."
            : "Meta could not return lead data. Retry; no submissions have been saved.",
      kind === "permission"
        ? 403
        : kind === "expired"
          ? 401
          : kind === "rate"
            ? 429
            : 502,
      kind === "rate" ? 60 : undefined,
    );
  }
}
function numeric(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,40}$/.test(value);
}
async function readBounded(response: Response) {
  if (!response.body) throw new Error("Empty response");
  const reader = response.body.getReader(),
    parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > 4 * 1024 * 1024) {
        await reader.cancel();
        throw new Error("Oversized response");
      }
      parts.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function graph(
  path: string,
  params: Record<string, string>,
  token: string,
  deadline: number,
): Promise<Record<string, unknown>> {
  if (
    !/^(?:me\/(?:accounts|permissions)|(?:act_)?\d+(?:\/(?:campaigns|ads|leadgen_forms|leads))?)$/.test(
      path,
    )
  )
    throw new ServiceError("Invalid lead resource.");
  const version = metaApiVersion();
  if (!/^v\d+\.\d+$/.test(version))
    throw new ServiceError("Meta API version is invalid.", 503);
  const secret = process.env.META_APP_SECRET?.trim();
  if (!secret)
    throw new ServiceError("Meta lead access is being configured.", 503);
  const url = new URL(`https://graph.facebook.com/${version}/${path}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  url.searchParams.set(
    "appsecret_proof",
    createHmac("sha256", secret).update(token).digest("hex"),
  );
  const remaining = deadline - Date.now();
  if (remaining <= 0)
    throw new ServiceError(
      "This lead request took too long. Narrow the date range and retry.",
      504,
    );
  let response: Response, raw: Record<string, unknown>;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(Math.min(remaining, 20000)),
    });
    raw = await readBounded(response);
  } catch {
    throw new LeadGraphError("unavailable");
  }
  if (!response.ok || !raw || raw.error) {
    const code = (raw?.error as { code?: number } | undefined)?.code;
    throw new LeadGraphError(
      code === 190
        ? "expired"
        : [10, 200, 294].includes(code ?? 0)
          ? "permission"
          : response.status === 429 || [4, 17, 32, 613].includes(code ?? 0)
            ? "rate"
            : "unavailable",
    );
  }
  return raw;
}
function page(raw: Record<string, unknown>) {
  if (
    !Array.isArray(raw.data) ||
    raw.data.some(
      (row) => !row || typeof row !== "object" || Array.isArray(row),
    )
  )
    throw new LeadGraphError("unavailable");
  const paging = raw.paging as
    { next?: unknown; cursors?: { after?: unknown } } | undefined;
  const after = paging?.next ? paging.cursors?.after : null;
  if (
    paging?.next &&
    (typeof after !== "string" ||
      after.length > 2048 ||
      !/^[\w=+\/-]+$/.test(after))
  )
    throw new LeadGraphError("unavailable");
  // Never follow provider URLs: only a cursor is reused on the fixed authenticated path.
  return {
    rows: raw.data as Record<string, unknown>[],
    after: typeof after === "string" ? after : null,
  };
}
async function all(
  path: string,
  params: Record<string, string>,
  token: string,
  deadline: number,
  cap: number,
) {
  const rows: Record<string, unknown>[] = [],
    seen = new Set<string>();
  let after: string | null = null;
  do {
    const result = page(
      await graph(
        path,
        { ...params, limit: "100", ...(after ? { after } : {}) },
        token,
        deadline,
      ),
    );
    rows.push(...result.rows);
    if (rows.length > cap)
      throw new ServiceError(
        "This source is too large to match safely. Narrow the campaign scope in Meta or contact support.",
        422,
      );
    after = result.after;
    if (after) {
      if (seen.has(after) || seen.size >= 50)
        throw new LeadGraphError("unavailable");
      seen.add(after);
    }
  } while (after);
  return rows;
}
export async function requireLeadPermissions(token: string, deadline: number) {
  const rows = await all("me/permissions", {}, token, deadline, 200),
    granted = new Set(
      rows.filter((r) => r.status === "granted").map((r) => r.permission),
    );
  const missing = META_LEAD_SCOPES.filter((scope) => !granted.has(scope));
  if (missing.length) throw new MissingLeadPermissionsError(missing);
}
export async function leadCampaigns(
  accountId: string,
  token: string,
  deadline: number,
): Promise<LeadCampaign[]> {
  const rows = await all(
    `act_${accountId}/campaigns`,
    { fields: "id,name,objective" },
    token,
    deadline,
    1000,
  );
  return rows
    .filter(
      (r) =>
        numeric(r.id) &&
        ["OUTCOME_LEADS", "LEAD_GENERATION"].includes(String(r.objective)),
    )
    .map((r) => ({
      id: r.id as string,
      name: typeof r.name === "string" ? r.name : (r.id as string),
    }));
}
interface LeadScope {
  campaign: LeadCampaign;
  ads: Map<string, string>;
  pages: Map<string, { name: string; token: string }>;
}
export async function leadScope(
  accountId: string,
  campaignId: string,
  token: string,
  deadline: number,
): Promise<LeadScope> {
  const campaign = await graph(
    campaignId,
    { fields: "id,name,account_id,objective" },
    token,
    deadline,
  );
  if (
    campaign.id !== campaignId ||
    String(campaign.account_id) !== accountId ||
    !["OUTCOME_LEADS", "LEAD_GENERATION"].includes(String(campaign.objective))
  )
    throw new ServiceError(
      "Choose a lead campaign from this linked ad account.",
      404,
    );
  const ads = await all(
      `${campaignId}/ads`,
      { fields: "id,name,creative{actor_id,object_story_spec}" },
      token,
      deadline,
      5000,
    ),
    pageIds = new Set<string>(),
    adMap = new Map<string, string>();
  for (const ad of ads) {
    if (!numeric(ad.id)) throw new LeadGraphError("unavailable");
    adMap.set(ad.id, typeof ad.name === "string" ? ad.name : ad.id);
    const creative = ad.creative as
      | { actor_id?: unknown; object_story_spec?: { page_id?: unknown } }
      | undefined;
    for (const id of [creative?.actor_id, creative?.object_story_spec?.page_id])
      if (numeric(id)) pageIds.add(id);
  }
  const accessible = await all(
      "me/accounts",
      { fields: "id,name,access_token" },
      token,
      deadline,
      1000,
    ),
    pages = new Map<string, { name: string; token: string }>();
  for (const p of accessible)
    if (
      numeric(p.id) &&
      pageIds.has(p.id) &&
      typeof p.access_token === "string" &&
      p.access_token
    )
      pages.set(p.id, {
        name: typeof p.name === "string" ? p.name : p.id,
        token: p.access_token,
      });
  return {
    campaign: {
      id: campaignId,
      name: typeof campaign.name === "string" ? campaign.name : campaignId,
    },
    ads: adMap,
    pages,
  };
}
export async function leadForms(
  scope: LeadScope,
  deadline: number,
): Promise<LeadForm[]> {
  const forms: LeadForm[] = [];
  for (const [pageId, p] of scope.pages) {
    const rows = await all(
      `${pageId}/leadgen_forms`,
      { fields: "id,name,status" },
      p.token,
      deadline,
      1000,
    );
    for (const f of rows)
      if (numeric(f.id))
        forms.push({
          id: f.id,
          pageId,
          pageName: p.name,
          name: typeof f.name === "string" ? f.name : f.id,
          status: typeof f.status === "string" ? f.status : "Unknown",
        });
  }
  if (forms.length > 1000)
    throw new ServiceError(
      "Too many forms to match safely. Contact support.",
      422,
    );
  return forms;
}
export async function leadSource(
  scope: LeadScope,
  pageId: string,
  formId: string,
  deadline: number,
) {
  const p = scope.pages.get(pageId);
  if (!p)
    throw new ServiceError(
      "This Page is not available for the selected campaign.",
      404,
    );
  const forms = await all(
    `${pageId}/leadgen_forms`,
    { fields: "id,name,status" },
    p.token,
    deadline,
    1000,
  );
  if (!forms.some((f) => f.id === formId))
    throw new ServiceError(
      "Choose a form from this campaign’s available Pages.",
      404,
    );
  return { token: p.token };
}
export async function leadPage(
  scope: LeadScope,
  formId: string,
  token: string,
  range: { start: string; end: string },
  deadline: number,
  after?: string,
): Promise<LeadPage> {
  const start = Date.parse(range.start + "T00:00Z"),
    end = Date.parse(range.end + "T00:00Z") + 86400000;
  const result = page(
    await graph(
      `${formId}/leads`,
      {
        fields:
          "id,created_time,ad_id,campaign_id,form_id,is_organic,field_data",
        limit: "100",
        filtering: JSON.stringify([
          {
            field: "time_created",
            operator: "GREATER_THAN",
            value: Math.floor(start / 1000) - 1,
          },
          {
            field: "time_created",
            operator: "LESS_THAN",
            value: Math.floor(end / 1000),
          },
        ]),
        ...(after ? { after } : {}),
      },
      token,
      deadline,
    ),
  );
  if (result.rows.length > 100) throw new LeadGraphError("unavailable");
  const leads: LeadRecord[] = [],
    ids = new Set<string>();
  for (const row of result.rows) {
    const when =
      typeof row.created_time === "string" ? Date.parse(row.created_time) : NaN;
    if (!numeric(row.id) || !Number.isFinite(when))
      throw new LeadGraphError("unavailable");
    if (
      when < start ||
      when >= end ||
      row.is_organic === true ||
      !numeric(row.ad_id) ||
      !scope.ads.has(row.ad_id) ||
      row.campaign_id !== scope.campaign.id ||
      row.form_id !== formId
    )
      continue;
    if (ids.has(row.id)) continue;
    ids.add(row.id);
    if (!Array.isArray(row.field_data) || row.field_data.length > 100)
      throw new LeadGraphError("unavailable");
    const answers: Record<string, string[]> = Object.create(null);
    for (const field of row.field_data as {
      name: unknown;
      values: unknown;
    }[]) {
      if (
        !field ||
        typeof field !== "object" ||
        typeof field.name !== "string" ||
        !field.name ||
        field.name.length > 200 ||
        !Array.isArray(field.values) ||
        field.values.length > 100 ||
        field.values.some((v) => typeof v !== "string" || v.length > 10000)
      )
        throw new LeadGraphError("unavailable");
      answers[field.name] = [
        ...(answers[field.name] ?? []),
        ...(field.values as string[]),
      ];
    }
    leads.push({
      id: row.id,
      createdTime: new Date(when).toISOString(),
      adId: row.ad_id,
      adName: scope.ads.get(row.ad_id)!,
      campaignId: scope.campaign.id,
      campaignName: scope.campaign.name,
      formId,
      answers,
    });
  }
  return {
    leads,
    after: result.after,
    filtered: leads.length !== result.rows.length,
  };
}
export async function exportLeads(
  scope: LeadScope,
  formId: string,
  token: string,
  range: { start: string; end: string },
  deadline: number,
) {
  const rows: LeadRecord[] = [],
    ids = new Set<string>(),
    seen = new Set<string>();
  let after: string | undefined,
    bytes = 0;
  do {
    const result = await leadPage(scope, formId, token, range, deadline, after);
    for (const row of result.leads)
      if (!ids.has(row.id)) {
        ids.add(row.id);
        bytes += new TextEncoder().encode(JSON.stringify(row)).length;
        if (bytes > 10 * 1024 * 1024)
          throw new ServiceError(
            "The export is too large. Narrow the date range; no partial file was downloaded.",
            422,
          );
        rows.push(row);
      }
    if (rows.length > MAX_EXPORT_LEADS)
      throw new ServiceError(
        "More than 5,000 matching leads. Narrow the date range; no partial file was downloaded.",
        422,
      );
    if (result.after) {
      if (seen.has(result.after) || seen.size >= 49)
        throw new ServiceError(
          "Export is too large to finish safely. Narrow the date range; no partial file was downloaded.",
          422,
        );
      seen.add(result.after);
    }
    after = result.after ?? undefined;
  } while (after);
  return rows;
}
