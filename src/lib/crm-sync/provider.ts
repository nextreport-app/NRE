import { ServiceError } from "../service-error";
import type { Credentials, CrmField } from "./model";
export const MAX_RECORDS = 10000;
const ZOHO = {
  us: ["accounts.zoho.com", "www.zohoapis.com"],
  eu: ["accounts.zoho.eu", "www.zohoapis.eu"],
  in: ["accounts.zoho.in", "www.zohoapis.in"],
  au: ["accounts.zoho.com.au", "www.zohoapis.com.au"],
  ca: ["accounts.zohocloud.ca", "www.zohoapis.ca"],
  jp: ["accounts.zoho.jp", "www.zohoapis.jp"],
  sa: ["accounts.zoho.sa", "www.zohoapis.sa"],
  cn: ["accounts.zoho.com.cn", "www.zohoapis.com.cn"],
} as const;
export class CrmProviderError extends ServiceError {
  constructor(
    kind: "credentials" | "scope" | "rate" | "large" | "incomplete" | "network",
  ) {
    super(
      kind === "credentials"
        ? "CRM credentials expired or were rejected. Reconnect this client’s CRM."
        : kind === "scope"
          ? "The CRM denied a required read permission. Check contact/lead and field-metadata read scopes."
          : kind === "rate"
            ? "The CRM is limiting requests. Retry later."
            : kind === "large"
              ? "The CRM source exceeds the supported 10,000-record or response-size limit. Use a filtered CSV export instead; no partial sync was saved."
              : kind === "incomplete"
                ? "The CRM returned incomplete or inconsistent pagination. No partial sync was saved."
                : "The CRM could not complete this read. Retry; the last good snapshot was kept.",
      kind === "credentials"
        ? 401
        : kind === "scope"
          ? 403
          : kind === "rate"
            ? 429
            : kind === "large"
              ? 422
              : 502,
      kind === "rate" ? 60 : undefined,
    );
  }
}
type Json = Record<string, unknown>;
function object(value: unknown): Json {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new CrmProviderError("incomplete");
  return value as Json;
}
function objects(value: unknown): Json[] {
  if (!Array.isArray(value)) throw new CrmProviderError("incomplete");
  return value.map(object);
}
function optional(value: unknown): Json | undefined {
  return value === undefined || value === null ? undefined : object(value);
}
async function bounded(response: Response) {
  if (!response.body) throw new CrmProviderError("network");
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 4 * 1024 * 1024) {
        await reader.cancel();
        throw new CrmProviderError("large");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of chunks) {
    bytes.set(part, offset);
    offset += part.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new CrmProviderError("network");
  }
}
// URLs are constructed only from the selected provider and fixed resource paths.
async function request(
  url: URL,
  token: string,
  deadline: number,
  method: "GET" | "POST" = "GET",
  body?: URLSearchParams,
) {
  const remain = deadline - Date.now();
  if (remain <= 0) throw new CrmProviderError("network");
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body
          ? { "Content-Type": "application/x-www-form-urlencoded" }
          : {}),
        ...(url.hostname === "services.leadconnectorhq.com"
          ? { Version: "2021-07-28" }
          : {}),
      },
      body: body?.toString(),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(Math.min(remain, 20000)),
    });
  } catch {
    throw new CrmProviderError("network");
  }
  if (response.status === 204) return {};
  const raw = await bounded(response);
  if (!response.ok)
    throw new CrmProviderError(
      response.status === 401
        ? "credentials"
        : response.status === 403
          ? "scope"
          : response.status === 429
            ? "rate"
            : "network",
    );
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new CrmProviderError("network");
  return object(raw);
}
export interface ProviderSession {
  credentials: Credentials;
  token: string;
  host: string;
}
export async function providerSession(
  credentials: Credentials,
  deadline: number,
): Promise<ProviderSession> {
  if (credentials.provider !== "zoho")
    return {
      credentials,
      token: credentials.token,
      host:
        credentials.provider === "hubspot"
          ? "api.hubapi.com"
          : "services.leadconnectorhq.com",
    };
  const [accounts, api] = ZOHO[credentials.region],
    body = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      refresh_token: credentials.refreshToken,
    });
  const raw = await request(
    new URL(`https://${accounts}/oauth/v2/token`),
    "",
    deadline,
    "POST",
    body,
  );
  if (typeof raw.access_token !== "string" || !raw.access_token || raw.error)
    throw new CrmProviderError("credentials");
  return { credentials, token: raw.access_token, host: api };
}
async function read(
  session: ProviderSession,
  path: string,
  params: Record<string, string>,
  deadline: number,
) {
  const url = new URL(`https://${session.host}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  // Zoho uses a provider-specific authorization scheme; access tokens remain out of URLs.
  if (session.credentials.provider === "zoho")
    return zohoRead(url, session.token, deadline);
  return request(url, session.token, deadline);
}
async function zohoRead(url: URL, token: string, deadline: number) {
  const remain = deadline - Date.now();
  if (remain <= 0) throw new CrmProviderError("network");
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(Math.min(remain, 20000)),
    });
  } catch {
    throw new CrmProviderError("network");
  }
  if (response.status === 204) return {};
  const raw = await bounded(response);
  if (!response.ok || raw?.status === "error")
    throw new CrmProviderError(
      response.status === 401
        ? "credentials"
        : response.status === 403
          ? "scope"
          : response.status === 429
            ? "rate"
            : "network",
    );
  return object(raw);
}
const scalar = (v: unknown) =>
  typeof v === "string"
    ? v
    : typeof v === "number" && Number.isFinite(v)
      ? String(v)
      : v == null
        ? ""
        : null;
const safeField = (s: unknown): s is string =>
  typeof s === "string" &&
  /^[A-Za-z0-9][A-Za-z0-9_.-]{0,149}$/.test(s) &&
  !s.startsWith("__crm_");
export async function providerFields(
  session: ProviderSession,
  deadline: number,
): Promise<CrmField[]> {
  const provider = session.credentials.provider,
    fields: CrmField[] = [];
  let rows: Json[];
  if (provider === "hubspot")
    rows = objects(
      (await read(session, "/crm/v3/properties/contacts", {}, deadline))
        .results,
    );
  else if (provider === "zoho")
    rows = objects(
      (
        await read(
          session,
          "/crm/v8/settings/fields",
          { module: "Leads" },
          deadline,
        )
      ).fields,
    );
  else {
    const location = (
      session.credentials as Extract<Credentials, { provider: "ghl" }>
    ).locationId;
    rows = objects(
      (
        await read(
          session,
          `/locations/${location}/customFields`,
          { model: "contact" },
          deadline,
        )
      ).customFields,
    );
  }
  for (const row of rows) {
    const id =
      provider === "hubspot"
        ? row.name
        : provider === "zoho"
          ? row.api_name
          : row.id;
    if (!safeField(id) || row.archived === true) continue;
    const type = String(
        provider === "hubspot"
          ? row.type
          : provider === "zoho"
            ? row.data_type
            : row.dataType,
      ),
      label = String(row.label ?? row.field_label ?? row.name ?? id).slice(
        0,
        200,
      );
    let kind: CrmField["kind"] = "text",
      options: CrmField["options"] = [];
    if (["date", "DATE"].includes(type)) kind = "date";
    else if (type === "datetime") kind = "datetime";
    else if (
      [
        "number",
        "currency",
        "double",
        "integer",
        "NUMERICAL",
        "MONETARY",
      ].includes(type)
    )
      kind = "number";
    else if (
      type === "picklist" ||
      ["SINGLE_OPTIONS", "RADIO"].includes(type) ||
      (type === "enumeration" &&
        ["select", "radio"].includes(String(row.fieldType)))
    ) {
      kind = "enum";
      const raw =
        provider === "hubspot"
          ? row.options
          : provider === "zoho"
            ? row.pick_list_values
            : row.picklistOptions;
      if (Array.isArray(raw))
        for (const value of raw) {
          const item =
              typeof value === "string"
                ? { value, label: value }
                : object(value),
            code = String(
              item.value ?? item.actual_value ?? item.display_value ?? "",
            ),
            name = String(item.label ?? item.display_value ?? code);
          if (
            code &&
            code.length <= 100 &&
            name.length <= 200 &&
            !options.some((o) => o.value === code)
          )
            options.push({ value: code, label: name });
        }
      options.push({
        value: "__crm_no_stage",
        label: "No current stage (use milestone history)",
      });
      if (options.length > 100) {
        kind = "text";
        options = [];
      }
    }
    fields.push({ id, label, kind, options });
  }
  if (fields.length > 1500) throw new CrmProviderError("large");
  return [
    {
      id: "__crm_record_id",
      label: "CRM acquisition record ID",
      kind: "text",
      options: [],
    },
    {
      id: "__crm_created_at",
      label: "CRM creation time",
      kind: "datetime",
      options: [],
    },
    {
      id: "__crm_currency",
      label: "Declared reporting currency",
      kind: "text",
      options: [],
    },
    ...fields,
  ];
}
export interface CrmRecord {
  id: string;
  created: string;
  values: Record<string, string>;
}
export async function providerRecords(
  session: ProviderSession,
  selected: string[],
  deadline: number,
): Promise<CrmRecord[]> {
  const fields = [...new Set(selected.filter((f) => !f.startsWith("__crm_")))];
  if (fields.some((f) => !safeField(f)) || fields.length > 12)
    throw new ServiceError("Choose valid CRM business fields.");
  const provider = session.credentials.provider,
    rows: CrmRecord[] = [],
    seen = new Set<string>();
  let cursor: string | undefined,
    zohoPage = 1,
    totalBytes = 0;
  for (let pageNumber = 0; pageNumber < 101; pageNumber++) {
    let raw: Json, items: Json[], next: string | undefined;
    if (provider === "hubspot") {
      raw = await read(
        session,
        "/crm/v3/objects/contacts",
        {
          limit: "100",
          properties: fields.join(","),
          ...(cursor ? { after: cursor } : {}),
        },
        deadline,
      );
      items = objects(raw.results);
      const more = optional(optional(raw.paging)?.next);
      next =
        more?.after === undefined
          ? undefined
          : (scalar(more.after) ?? undefined);
      if (more && !next) throw new CrmProviderError("incomplete");
    } else if (provider === "zoho") {
      raw = await read(
        session,
        "/crm/v8/Leads",
        {
          fields: [...new Set(["id", "Created_Time", ...fields])].join(","),
          per_page: "200",
          converted: "both",
          ...(cursor ? { page_token: cursor } : { page: String(zohoPage) }),
        },
        deadline,
      );
      if (!raw.data && !raw.info) return rows;
      items = objects(raw.data);
      const info = optional(raw.info);
      if (!info || typeof info.more_records !== "boolean")
        throw new CrmProviderError("incomplete");
      if (info?.more_records) {
        if (typeof info.next_page_token === "string")
          next = info.next_page_token;
        else if (zohoPage < 10) {
          zohoPage++;
          next = `page:${zohoPage}`;
        } else throw new CrmProviderError("incomplete");
      }
    } else {
      const location = (
          session.credentials as Extract<Credentials, { provider: "ghl" }>
        ).locationId,
        parts = cursor
          ? (JSON.parse(cursor) as { startAfter: string; startAfterId: string })
          : undefined;
      raw = await read(
        session,
        "/contacts/",
        { locationId: location, limit: "100", ...(parts ?? {}) },
        deadline,
      );
      items = objects(raw.contacts);
      const metadata = optional(raw.meta);
      if (!metadata) throw new CrmProviderError("incomplete");
      if (
        typeof metadata.total === "number" &&
        metadata.total > rows.length + items.length &&
        !metadata.nextPageUrl
      )
        throw new CrmProviderError("incomplete");
      if (metadata?.nextPageUrl) {
        let nextUrl: URL;
        try {
          if (typeof metadata.nextPageUrl !== "string") throw Error();
          nextUrl = new URL(metadata.nextPageUrl);
        } catch {
          throw new CrmProviderError("incomplete");
        }
        if (
          nextUrl.protocol !== "https:" ||
          nextUrl.hostname !== session.host ||
          nextUrl.pathname !== "/contacts/" ||
          nextUrl.username ||
          nextUrl.password ||
          nextUrl.port
        )
          throw new CrmProviderError("incomplete");
        const startAfter = nextUrl.searchParams.get("startAfter"),
          startAfterId = nextUrl.searchParams.get("startAfterId");
        if (
          !startAfter ||
          !/^\d{1,20}$/.test(startAfter) ||
          !startAfterId ||
          !/^[A-Za-z0-9_-]{1,100}$/.test(startAfterId)
        )
          throw new CrmProviderError("incomplete");
        next = JSON.stringify({ startAfter, startAfterId });
      }
    }
    if (items.length > 200) throw new CrmProviderError("incomplete");
    for (const record of items) {
      if (
        provider === "ghl" &&
        record.locationId !== undefined &&
        record.locationId !==
          (session.credentials as Extract<Credentials, { provider: "ghl" }>)
            .locationId
      )
        throw new CrmProviderError("incomplete");
      if (typeof record.id === "number" && !Number.isSafeInteger(record.id))
        throw new CrmProviderError("incomplete");
      const id = scalar(record.id),
        created = scalar(
          provider === "hubspot"
            ? record.createdAt
            : provider === "zoho"
              ? record.Created_Time
              : record.dateAdded,
        );
      if (!id || !/^[A-Za-z0-9][A-Za-z0-9:_-]{0,199}$/.test(id) || !created)
        throw new CrmProviderError("incomplete");
      const data =
        provider === "hubspot"
          ? record.properties
          : provider === "zoho"
            ? record
            : Object.fromEntries(
                (Array.isArray(record.customFields)
                  ? record.customFields
                  : []
                ).map((value) => {
                  const field = object(value);
                  return [String(field.id), field.value];
                }),
              );
      const properties = object(data);
      const values: Record<string, string> = Object.create(null);
      for (const field of fields) {
        const value = scalar(properties[field]);
        if (value === null || value.length > 1000)
          throw new CrmProviderError("incomplete");
        values[field] = value.trim();
      }
      const normalized = { id, created, values };
      totalBytes += new TextEncoder().encode(JSON.stringify(normalized)).length;
      if (totalBytes > 10 * 1024 * 1024) throw new CrmProviderError("large");
      rows.push(normalized);
      if (rows.length > MAX_RECORDS) throw new CrmProviderError("large");
    }
    if (!next) return rows;
    if (!items.length || next.length > 2048 || seen.has(next))
      throw new CrmProviderError("incomplete");
    seen.add(next);
    if (provider === "zoho" && next.startsWith("page:")) cursor = undefined;
    else cursor = next;
  }
  throw new CrmProviderError("large");
}
