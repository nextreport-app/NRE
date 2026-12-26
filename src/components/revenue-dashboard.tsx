"use client";
import { SaveReportEvidence } from "./save-report-evidence";
import { formatClientTimestamp, formatUnambiguousDate } from "@/lib/client-date-format";
import Link from "next/link";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import { PerformanceEmptyState } from "./performance-empty-state";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Papa from "papaparse";
import { OverviewNavigation } from "./overview-navigation";
import {
  configSchema,
  snapshotFresh,
  type Provider,
  type CrmConfig,
  type CrmField,
  type RevenueSnapshot,
  type Credentials,
} from "@/lib/crm-sync/model";
import type { CrmMapping } from "@/lib/experiments/crm-mapping";
type ClientOption = {
  id: string;
  accountName: string;
  currency: string;
  timezone: string;
};
type Source = {
  id: string;
  provider: Provider;
  version: number;
  fields: CrmField[];
  config: CrmConfig | null;
  error: string | null;
  lastSyncedAt: string | null;
  lastAttemptAt: string | null;
  syncing: boolean;
  snapshot: RevenueSnapshot | null;
  fresh: boolean;
  bindingChanged: boolean;
};
const input =
  "mt-1 min-h-10 w-full min-w-0 rounded-lg border border-dash-border bg-dash-bg px-3 py-2 text-sm";
const button =
  "min-h-10 rounded-lg border border-dash-border px-3 py-2 text-sm font-semibold text-dash-accent disabled:opacity-50";
const primary = `nre-revenue-primary ${button}`;
export function RevenueDashboard({
  clients,
  initialClientId,
}: {
  clients: ClientOption[];
  initialClientId: string;
}) {
  const [selected, setSelected] = useState(
    clients.some((c) => c.id === initialClientId) ? initialClientId : "",
  );
  const client = clients.find((c) => c.id === selected);
  return (
    <div className="nre-performance-page nre-revenue-dashboard">
      <h1 className="nre-performance-page-title">Leads &amp; revenue</h1>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        Follow recorded leads through qualification and sales. Match campaigns by ID to compare acquisition costs.
      </p>
      <OverviewNavigation current="revenue" clientId={selected} />
      {!!clients.length && (
        <label className="mt-4 block max-w-xl text-sm">
          Client
          <select
            aria-label="Revenue client"
            className={input}
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Choose a client</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.accountName}
              </option>
            ))}
          </select>
        </label>
      )}
      {!clients.length && (
        <PerformanceEmptyState
          title="Connect campaign results to sales"
          description="Add a client, then connect their CRM to follow leads through to customers and revenue."
        />
      )}
      {client && <>
        <section aria-label="Sales evidence setup" className="mt-5 rounded-xl border border-dash-border bg-dash-accent/5 p-4">
          <h2 className="text-base font-semibold">Connect campaign results to sales</h2>
          <p className="mt-2 text-sm leading-relaxed text-dash-ink-secondary">Connect your CRM → map campaign IDs and sales milestones → sync. HubSpot, Zoho and GoHighLevel are supported; only aggregate outcomes are saved.</p>
          <p className="mt-2 text-sm leading-relaxed text-dash-ink-secondary">Recent leads need time to convert. Keep a consistent outcome window; recorded won value is not profit or collected cash.</p>
          <Link href={`/compass?client=${encodeURIComponent(client.id)}`} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-dash-accent hover:underline">Explain saved outcomes in Compass →</Link>
        </section>
        <RevenueClient key={client.id} client={client} />
      </>}
    </div>
  );
}
function RevenueClient({ client }: { client: ClientOption }) {
  const [source, setSource] = useState<Source | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [dirty, setDirty] = useState(false),
    generation = useRef(0),
    controller = useRef<AbortController | null>(null),
    endpoint = `/api/clients/${encodeURIComponent(client.id)}/crm`;
  useEffect(() => {
    const abort = new AbortController();
    void fetchWithTimeout(endpoint, { cache: "no-store", signal: abort.signal })
      .then(async (response) => {
        const value = await response.json();
        if (!response.ok)
          throw Error(value.error ?? "CRM source could not load.");
        if (!abort.signal.aborted) setSource(value.source);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(requestErrorMessage(e,"CRM source could not load. Retry with Reload CRM source."));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => {
      abort.abort();
      // Invalidate every request started after mount; the latest generation is intentional.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      generation.current++;
      controller.current?.abort();
    };
  }, [endpoint]);
  async function action(payload: unknown) {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const key = ++generation.current;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetchWithTimeout(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify(payload),
          signal: abort.signal,
        }, 180_000),
        value = await response.json();
      if (!response.ok)
        throw Error(value.error ?? "CRM action did not finish.");
      if (key !== generation.current) return false;
      setSource(value.source);
      setDirty(false);
      setNotice(
        "CRM settings/results updated. Raw customer records are not stored in NextReport.",
      );
      return true;
    } catch (e) {
      if (key === generation.current && !abort.signal.aborted) {
        if ((payload as { action?: string }).action === "sync")
          setSource((old) =>
            old
              ? {
                  ...old,
                  fresh: false,
                  error:
                    e instanceof Error ? e.message : "CRM sync did not finish.",
                }
              : old,
          );
        setError(e instanceof TypeError || (e instanceof Error && e.name === "TimeoutError")
          ? "CRM update could not be confirmed. Reload the source before retrying."
          : requestErrorMessage(e, "CRM update could not be confirmed. Reload the source before retrying."));
      }
      return false;
    } finally {
      if (key === generation.current) setBusy(false);
    }
  }
  async function reload() {
    setLoading(true);
    try {
      const response = await fetchWithTimeout(endpoint, { cache: "no-store" }),
        value = await response.json();
      if (!response.ok) throw Error(value.error ?? "Reload failed");
      setSource(value.source);
      setDirty(false);
      setError("");
    } catch (e) {
      setError(requestErrorMessage(e,"CRM source could not load. Retry with Reload CRM source."));
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="mt-5 space-y-4">
      {loading && <p role="status">Loading CRM source…</p>}
      {error && (
        <p role="alert" className="text-sm text-dash-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={button}
          disabled={busy || loading}
          onClick={() => void reload()}
        >
          Reload CRM source
        </button>
        {source?.config && (
          <button
            type="button"
            disabled={busy || loading || dirty || source.syncing}
            className={primary}
            onClick={() =>
              void action({ action: "sync", version: source.version })
            }
          >
            {busy
              ? "Syncing…"
              : source.syncing
                ? "Sync already running"
                : "Sync CRM & campaign spend"}
          </button>
        )}
      </div>
      {dirty && (
        <p className="text-sm">
          Save the mapping changes or reload before syncing.
        </p>
      )}
      <ConnectionForm
        key={`connection:${source?.id ?? "none"}:${source?.version ?? 0}`}
        provider={source?.provider}
        existing={!!source}
        busy={busy || loading}
        connect={(credentials) =>
          action({
            action: "connect",
            credentials,
            version: source?.version ?? null,
          })
        }
      />
      {source && (
        <>
          <details className="rounded-lg border border-dash-border p-3">
            <summary className="cursor-pointer text-sm">
              Refresh CRM field choices
            </summary>
            <p className="mt-2 text-xs">
              Read the latest properties and stage options using the saved
              connection. This resets the mapping/report and disables daily
              sync; confirm the new mapping before syncing again.
            </p>
            <button
              type="button"
              className={`${button} mt-3`}
              disabled={busy || source.syncing}
              onClick={() =>
                void action({
                  action: "refresh-fields",
                  version: source.version,
                })
              }
            >
              Refresh fields and reset mapping
            </button>
          </details>
          <MappingForm
            key={`${source.id}:${source.version}`}
            source={source}
            client={client}
            busy={busy || loading}
            onDirty={() => setDirty(true)}
            save={(config) =>
              action({ action: "configure", version: source.version, config })
            }
          />
          <p className="text-xs text-dash-ink-secondary">
            {{ hubspot: "HubSpot", ghl: "GoHighLevel", zoho: "Zoho" }[source.provider]} · reporting currency {client.currency} · calendar{" "}
            {client.timezone}.{" "}
            {source.lastAttemptAt
              ? `Last attempt: ${formatClientTimestamp(source.lastAttemptAt, client.currency, client.timezone)}. `
              : ""}
            {source.config?.autoSync
              ? "Scheduled automatic sync attempts are enabled."
              : "Scheduled automatic sync is off."}
          </p>
          {source.error && (
            <p
              role="alert"
              className="rounded-lg border border-amber-400/40 p-3 text-sm"
            >
              Last sync did not complete: {source.error} The prior report, if
              shown, is saved data.
            </p>
          )}
          {source.bindingChanged && (
            <p className="text-sm">
              The client’s ad account, currency or timezone changed. Sync again
              before viewing the report.
            </p>
          )}
          {source.snapshot ? (
            <><RevenueReport snapshot={source.snapshot} fresh={source.fresh} />
            {source.fresh && !source.bindingChanged && <SaveReportEvidence client={{id:client.id,accountName:client.accountName}} input={{kind:"CRM",checkedAt:source.snapshot.checkedAt}}/>}</>
          ) : (
            <p className="rounded-xl border border-dash-border p-4 text-sm">
              {source.config
                ? "No report for the current mapping yet. Run a sync."
                : "Confirm the field mapping before syncing CRM records."}
            </p>
          )}
          <details className="rounded-lg border border-dash-border p-3">
            <summary className="cursor-pointer text-sm">Disconnect CRM</summary>
            <p className="mt-2 text-xs">
              Remove this client’s stored credential, mapping and aggregate
              snapshot. CRM records are not changed.
            </p>
            <button
              className={`${button} mt-3`}
              disabled={busy}
              type="button"
              onClick={() =>
                void action({ action: "disconnect", version: source.version })
              }
            >
              Disconnect and remove saved CRM report
            </button>
          </details>
        </>
      )}
    </div>
  );
}
function ConnectionForm({
  provider = "hubspot",
  existing,
  busy,
  connect,
}: {
  provider?: Provider;
  existing: boolean;
  busy: boolean;
  connect: (credentials: Credentials) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState<Provider>(provider),
    [problem, setProblem] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      data = new FormData(form),
      get = (key: string) => String(data.get(key) ?? "").trim();
    setProblem("");
    const credentials =
      selected === "hubspot"
        ? { provider: selected, token: get("token") }
        : selected === "ghl"
          ? {
              provider: selected,
              token: get("token"),
              locationId: get("locationId"),
            }
          : {
              provider: selected,
              region: get("region"),
              clientId: get("clientId"),
              clientSecret: get("clientSecret"),
              refreshToken: get("refreshToken"),
            };
    const { credentialsSchema } = await import("@/lib/crm-sync/model");
    const parsed = credentialsSchema.safeParse(credentials);
    if (!parsed.success) {
      setProblem(parsed.error.issues[0].message);
      return;
    }
    if (await connect(parsed.data)) form.reset();
  }
  return (
    <details
      open={!existing}
      className="rounded-xl border border-dash-border bg-dash-bg p-4"
    >
      <summary className="cursor-pointer font-semibold">
        {existing ? "Reconnect / replace CRM connection" : "Connect a CRM"}
      </summary>
      <p className="mt-2 text-xs">
        One CRM source per client. Use an authorized read-only private
        integration. Credentials are encrypted on the server and never returned
        to the dashboard. Replacing a connection resets the saved mapping and
        report.
      </p>
      <form
        key={selected}
        onSubmit={(e) => void submit(e)}
        className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2"
      >
        <label className="min-w-0 text-sm">
          CRM provider
          <select
            aria-label="CRM provider"
            className={input}
            value={selected}
            onChange={(e) => setSelected(e.target.value as Provider)}
          >
            <option value="hubspot">HubSpot contacts</option>
            <option value="zoho">Zoho CRM Leads (including converted)</option>
            <option value="ghl">GoHighLevel location contacts</option>
          </select>
        </label>
        {selected !== "zoho" ? (
          <label className="min-w-0 text-sm">
            {selected === "hubspot"
              ? "Private app access token"
              : "Location private integration token"}
            <input
              aria-label="CRM access token"
              name="token"
              type="password"
              autoComplete="off"
              className={input}
              required
              minLength={10}
              maxLength={2000}
            />
          </label>
        ) : (
          <>
            <label className="min-w-0 text-sm">
              Zoho data center
              <select
                aria-label="Zoho data center"
                name="region"
                className={input}
              >
                {["us", "eu", "in", "au", "ca", "jp", "sa", "cn"].map((r) => (
                  <option key={r} value={r}>
                    {r.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0 text-sm">
              OAuth client ID
              <input
                name="clientId"
                className={input}
                required
                autoComplete="off"
              />
            </label>
            <label className="min-w-0 text-sm">
              OAuth client secret
              <input
                name="clientSecret"
                type="password"
                className={input}
                required
                autoComplete="off"
              />
            </label>
            <label className="min-w-0 text-sm">
              OAuth refresh token
              <input
                name="refreshToken"
                type="password"
                className={input}
                required
                autoComplete="off"
              />
            </label>
          </>
        )}
        {selected === "ghl" && (
          <label className="min-w-0 text-sm">
            Location ID
            <input
              aria-label="GHL location ID"
              name="locationId"
              className={input}
              required
              maxLength={100}
            />
          </label>
        )}
        <p className="text-xs sm:col-span-2">
          {selected === "hubspot"
            ? "Grant contact and contact-property/schema read permissions."
            : " "}{" "}
          {selected === "zoho"
            ? "Use a self-client refresh grant with ZohoCRM.modules.leads.READ and ZohoCRM.settings.fields.READ for the selected data center."
            : ""}
          {selected === "ghl"
            ? "Grant contacts.readonly and locations/customFields.readonly for this location."
            : ""}{" "}
          Milestones and won value must already exist as contact/lead
          properties; opportunity/deal line-item joins are not inferred.
        </p>
        {problem && (
          <p role="alert" className="text-sm text-dash-error sm:col-span-2">
            {problem}
          </p>
        )}
        <button disabled={busy} className={primary}>
          {busy
            ? "Connecting…"
            : existing
              ? "Replace CRM connection"
              : "Connect and load field choices"}
        </button>
      </form>
    </details>
  );
}
function MappingForm({
  source,
  client,
  busy,
  onDirty,
  save,
}: {
  source: Source;
  client: ClientOption;
  busy: boolean;
  onDirty: () => void;
  save: (config: CrmConfig) => Promise<boolean>;
}) {
  const previous = source.config,
    [unit, setUnit] = useState<CrmMapping["unit"]>(
      previous?.mapping.unit ?? "lead",
    ),
    [columns, setColumns] = useState<CrmMapping["columns"]>(
      previous?.mapping.columns ?? {
        id: "__crm_record_id",
        acquired: "__crm_created_at",
        campaign: "",
        stage: "",
        qualified: null,
        won: "",
        revenue: null,
        currency: null,
      },
    ),
    [stages, setStages] = useState<CrmMapping["stages"]>(
      previous?.mapping.stages ?? {},
    ),
    [days, setDays] = useState<7 | 30 | 90>(previous?.days ?? 30),
    [lag, setLag] = useState(previous?.maturityDays ?? 7),
    [auto, setAuto] = useState(previous?.autoSync ?? false),
    [fixed, setFixed] = useState(previous?.fixedCurrency ?? false),
    [valueAtWon, setValue] = useState(previous?.mapping.revenueAtWon ?? false),
    [confirmed, setConfirmed] = useState(false),
    [error, setError] = useState("");
  const stage = source.fields.find((f) => f.id === columns.stage),
    roleLabels = {
      campaign: "Campaign/source ID property",
      stage: "Lifecycle stage property",
      qualified: "First-qualified milestone property",
      won: "First-won milestone property",
      revenue: "Won value property (optional)",
      currency: "Currency property (for won values)",
    };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const parsed = configSchema.safeParse({
      mapping: {
        version: 1,
        provider: source.provider,
        unit,
        columns,
        campaignId: "all-campaigns",
        currency: client.currency,
        dateFormat: "iso",
        stages,
        revenueAtWon: valueAtWon,
      },
      days,
      maturityDays: lag,
      fixedCurrency: fixed,
      autoSync: auto,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    if (!confirmed) {
      setError(
        "Confirm the acquisition and milestone definitions before saving.",
      );
      return;
    }
    await save(parsed.data);
  }
  return (
    <details
      open={!previous}
      className="rounded-xl border border-dash-border bg-dash-bg p-4"
    >
      <summary className="cursor-pointer font-semibold">
        CRM field mapping &amp; sync settings
      </summary>
      <p className="mt-2 text-xs">
        Record IDs and creation times come from the CRM. Map stable acquisition
        campaign IDs—not campaign names, email or current contact owner. Use
        first lifecycle milestones and value recorded at first win; for Meta
        cost matching, capture the numeric Meta campaign ID at acquisition.
        Internal CRM campaign IDs are not matched automatically. Current
        lifetime value is not a comparable cohort outcome.
      </p>
      <form
        className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2"
        onSubmit={(e) => void submit(e)}
        onChange={(event) => {
          if (
            event.target instanceof HTMLInputElement &&
            event.target.getAttribute("aria-label") === "Confirm CRM mapping"
          )
            return;
          onDirty();
          setConfirmed(false);
        }}
      >
        <label className="min-w-0 text-sm">
          Acquisition record unit
          <select
            aria-label="Acquisition record unit"
            className={input}
            value={unit}
            onChange={(e) => setUnit(e.target.value as CrmMapping["unit"])}
          >
            <option value="lead">One lead acquisition record</option>
            <option value="purchase">
              One customer acquisition record (no lead counts)
            </option>
          </select>
        </label>
        {Object.entries(roleLabels).map(([key, label]) => {
          const options = source.fields.filter(
            (f) =>
              !["__crm_record_id", "__crm_created_at"].includes(f.id) &&
              (key !== "stage" || f.kind === "enum") &&
              (key === "currency" || f.id !== "__crm_currency"),
          );
          return (
            <label key={key} className="min-w-0 text-sm">
              {label}
              <select
                aria-label={label}
                className={input}
                value={columns[key as keyof typeof columns] ?? ""}
                onChange={(e) => {
                  setColumns((old) => ({
                    ...old,
                    [key]:
                      e.target.value ||
                      (["qualified", "revenue", "currency"].includes(key)
                        ? null
                        : ""),
                  }));
                  if (key === "stage") setStages({});
                }}
              >
                <option value="">Not mapped</option>
                {options.map((f) => (
                  <option value={f.id} key={f.id}>
                    {f.label} ({f.id})
                  </option>
                ))}
              </select>
            </label>
          );
        })}
        <label className="min-w-0 text-sm">
          Rolling acquisition window
          <select
            aria-label="Rolling acquisition window"
            className={input}
            value={days}
            onChange={(e) => setDays(Number(e.target.value) as 7 | 30 | 90)}
          >
            <option value="7">7 days</option>
            <option value="30">30 days</option>
            <option value="90">90 days</option>
          </select>
        </label>
        <label className="min-w-0 text-sm">
          Outcome maturation lag (days)
          <input
            aria-label="Outcome maturation lag"
            className={input}
            type="number"
            min="0"
            max="365"
            value={lag}
            onChange={(e) => setLag(Number(e.target.value))}
          />
        </label>
        {stage && (
          <div className="sm:col-span-2">
            <h3 className="text-sm font-semibold">
              Classify every available stage
            </h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {stage.options.map((option) => (
                <label
                  className="min-w-0 break-words text-sm"
                  key={option.value}
                >
                  {option.label}
                  <select
                    aria-label={`Stage ${option.value}`}
                    className={input}
                    value={
                      Object.hasOwn(stages, option.value)
                        ? stages[option.value]
                        : ""
                    }
                    onChange={(e) => {
                      const value = e.target.value;
                      setStages((old) => {
                        const next = { ...old };
                        if (value)
                          Object.defineProperty(next, option.value, {
                            value,
                            enumerable: true,
                            writable: true,
                            configurable: true,
                          });
                        else delete next[option.value];
                        return next;
                      });
                    }}
                  >
                    <option value="">Choose classification</option>
                    <option value="other">Other (use milestone history)</option>
                    <option value="qualified">Qualified</option>
                    <option value="won">Won / customer</option>
                  </select>
                </label>
              ))}
            </div>
          </div>
        )}
        {columns.revenue && (
          <label className="flex items-start gap-2 text-xs sm:col-span-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={valueAtWon}
              onChange={(e) => setValue(e.target.checked)}
            />
            The value is recorded at first win, not current lifetime value,
            later recurring revenue or realized profit. Refunds and later
            adjustments need separate reconciliation.
          </label>
        )}
        {columns.currency === "__crm_currency" && (
          <label className="flex items-start gap-2 text-xs sm:col-span-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={fixed}
              onChange={(e) => setFixed(e.target.checked)}
            />
            All CRM amounts already use {client.currency}. Do not assume a
            currency conversion.
          </label>
        )}
        <label className="flex items-start gap-2 text-xs sm:col-span-2">
          <input
            aria-label="Daily CRM sync"
            type="checkbox"
            className="mt-1"
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
          />
          Queue automatic read-only sync attempts using these saved settings.
        </label>
        <label className="flex items-start gap-2 text-xs sm:col-span-2">
          <input
            aria-label="Confirm CRM mapping"
            type="checkbox"
            className="mt-1"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          I verified one acquisition record per entity, exact campaign ID
          capture, complete first-milestone history and the report
          currency/calendar ({client.currency}, {client.timezone}). Date-only
          milestone fields use that calendar. This source covers the available
          CRM records; no opportunity/deal joins are implied.
        </label>
        <p className="text-xs text-dash-ink-secondary sm:col-span-2">
          Each sync reads at most 10,000 available contacts/leads and fails
          without saving a partial report if that source limit is exceeded.
          Settings changes invalidate the old snapshot. The daily worker
          processes a bounded queue when configured; busy or large sources may
          need a manual retry. Last attempt and snapshot time remain visible.
        </p>
        {error && (
          <p role="alert" className="text-sm text-dash-error sm:col-span-2">
            {error}
          </p>
        )}
        <button className={primary} disabled={busy}>
          Save CRM mapping
        </button>
      </form>
    </details>
  );
}
function RevenueReport({
  snapshot,
  fresh,
}: {
  snapshot: RevenueSnapshot;
  fresh: boolean;
}) {
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const tick = () => setClock(Date.now()),
      first = setTimeout(tick, 0),
      timer = setInterval(tick, 60000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [snapshot.checkedAt]);
  const usable = fresh && snapshotFresh(snapshot, snapshot.sourceVersion, null, new Date(clock));
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [expanded, setExpanded] = useState(false);
  const rows = snapshot.campaigns.filter(
      (row) =>
        (filter === "all" || row.match === filter) &&
        `${row.name} ${row.campaignId ?? ""}`
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    ),
    shown = expanded ? rows : rows.slice(0, 100);
  const count = (key: "leads" | "qualified" | "customers") => {
    const actual = snapshot.campaigns.filter((c) => c.matureRecords > 0);
    return actual.length > 0 && actual.every((c) => c[key] !== null)
      ? actual.reduce((sum, c) => sum + (c[key] ?? 0), 0)
      : null;
  };
  const totals = [
    [
      "Mature acquisition records",
      snapshot.campaigns.reduce((n, c) => n + c.matureRecords, 0),
    ],
    ["Recorded qualified leads", count("qualified")],
    ["Recorded won customers", count("customers")],
    ["Still-maturing records", snapshot.immature],
    ["Unattributed CRM records", snapshot.unattributed],
    ["Exact duplicate rows ignored", snapshot.duplicates],
  ] as const;
  const money = (n: number | null) =>
    n === null
      ? "—"
      : `${snapshot.currency} ${n.toLocaleString("en", { maximumFractionDigits: 2 })}`;
  const columns: [string, (row: RevenueSnapshot["campaigns"][number]) => string | number][] = [
    ["Attribution", row => row.match.replaceAll("-", " ")],
    ["Mature records", row => row.matureRecords],
    ["Leads", row => row.leads ?? "—"],
    ["Qualified", row => row.qualified ?? "—"],
    ["Won", row => row.customers ?? "—"],
    ["Won value", row => money(row.value)],
    ["Meta spend", row => money(row.spend)],
    ["Cost / qualified", row => money(row.costPerQualified)],
    ["Cost / customer", row => money(row.costPerCustomer)],
    ["Won value / spend", row => row.valuePerSpend === null ? "—" : `${row.valuePerSpend.toFixed(2)}×`],
    ["Maturing", row => row.immatureRecords],
  ];
  function download() {
    const data = rows.map((r) => ({
      campaign_id: r.campaignId ?? "",
      campaign: r.name,
      match: r.match,
      provider: snapshot.provider,
      checked_at: snapshot.checkedAt,
      saved_snapshot: !usable,
      maturity_days: snapshot.maturityDays,
      mapping_revision: snapshot.sourceVersion,
      report_start: snapshot.period.start,
      report_end: snapshot.period.end,
      mature_start: snapshot.maturePeriod?.start ?? "",
      mature_end: snapshot.maturePeriod?.end ?? "",
      currency: snapshot.currency,
      timezone: snapshot.timezone,
      mature_records: r.matureRecords,
      immature_records: r.immatureRecords,
      leads: r.leads,
      qualified: r.qualified,
      won: r.customers,
      recorded_won_value: r.value,
      meta_spend: r.spend,
      cost_per_qualified: r.costPerQualified,
      cost_per_customer: r.costPerCustomer,
      recorded_value_per_spend: r.valuePerSpend,
    }));
    const safeData = data.map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key,
          typeof value === "string" &&
          (/^\s*[=+@-]/.test(value) ||
            (key === "campaign_id" && /^\d{15,}$/.test(value)))
            ? "'" + value
            : value,
        ]),
      ),
    );
    const csv = Papa.unparse(safeData, { escapeFormulae: true }),
      url = URL.createObjectURL(
        new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
      ),
      a = document.createElement("a");
    a.href = url;
    a.download = `nextreport-campaign-outcomes-${snapshot.period.start}-${snapshot.period.end}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="rounded-2xl border border-dash-border bg-dash-bg p-3 sm:p-4">
      <h2 className="text-xl font-bold">Campaign outcome report</h2>
      <p className="mt-2 text-sm">
        Acquisition window: {formatUnambiguousDate(snapshot.period.start)} – {formatUnambiguousDate(snapshot.period.end)} ·{" "}
        {snapshot.timezone}. Last successful sync: {formatClientTimestamp(snapshot.checkedAt, snapshot.currency, snapshot.timezone)} ({snapshot.timezone}).
      </p>
      <p className="mt-2 text-xs">
        {snapshot.maturePeriod
          ? `Mature cohort / spend window: ${formatUnambiguousDate(snapshot.maturePeriod.start)} – ${formatUnambiguousDate(snapshot.maturePeriod.end)}.`
          : "All selected cohorts are still maturing; outcomes and cost ratios are withheld."}{" "}
        Each acquisition cohort has {snapshot.maturityDays} days to reach its
        first milestones.
      </p>
      {!usable && (
        <p
          role="status"
          className="mt-3 rounded-lg border border-amber-400/40 p-3 text-sm"
        >
          Saved or stale snapshot. Sync successfully before making a performance
          decision.
        </p>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {totals.map(([label, value]) => (
          <div className="rounded-lg border border-dash-border p-3" key={label}>
            <p className="text-xs text-dash-ink-secondary">{label}</p>
            <p className="mt-1 text-xl font-bold">{value ?? "—"}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 rounded-lg border border-blue-400/30 p-3 text-sm">
        <p className="font-semibold">What to check next</p>
        {snapshot.unattributed > 0 && (
          <p className="mt-2">
            {snapshot.unattributed} available CRM records have no usable
            campaign ID. Check ID capture at acquisition before judging campaign
            quality.
          </p>
        )}
        {snapshot.campaigns.some((c) => c.match === "no-crm-records") && (
          <p className="mt-2">
            Some spending campaigns have no matched CRM cohort. Their outcomes
            are unknown; this is not evidence that they generated no leads.
          </p>
        )}
        {snapshot.immature > 0 && (
          <p className="mt-2">
            {snapshot.immature} records are still within the outcome lag. Wait
            for maturation before comparing their quality.
          </p>
        )}
        <p className="mt-2">{snapshot.metaStatus}</p>
      </div>
      <p className="mt-3 text-xs text-dash-ink-secondary">
        Won value is the amount recorded at first win, potentially booked value
        rather than realized cash. Exact-ID matches are configured attribution,
        not proof of causation. Counts represent available CRM acquisition
        records, not deduplicated people across CRMs. Meta and CRM conversions
        are not added together. Small samples can produce unstable ratios.
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="w-full min-w-0 text-sm sm:w-auto sm:flex-1">
          Find campaign
          <input
            aria-label="Find revenue campaign"
            className={input}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="w-full min-w-0 text-sm sm:w-auto">
          Attribution
          <select
            aria-label="Revenue attribution filter"
            className={input}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {[
              ["all", "All campaigns"],
              ["matched", "Matched to Meta"],
              ["unmatched", "Unmatched CRM IDs"],
              ["unattributed", "No CRM campaign ID"],
              ["no-crm-records", "Meta spend without CRM records"],
            ].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!rows.length}
          className={button}
          onClick={download}
        >
          Download outcome report CSV
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4">
        <p role="status" className="text-sm font-medium">
          {rows.length} of {snapshot.campaigns.length} campaigns
        </p>
        {(search || filter !== "all") && (
          <button type="button" className="min-h-11 text-sm font-semibold text-dash-accent underline"
            onClick={() => { setSearch(""); setFilter("all"); setExpanded(false); }}>
            Clear filters
          </button>
        )}
      </div>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        A dash means the metric is unavailable. The CSV includes every campaign matching your filters.
        <span className="hidden sm:inline"> Scroll across for costs and won value.</span>
      </p>
      {!rows.length ? (
        <p className="mt-3 text-sm">
          {snapshot.campaigns.length ? "No campaigns match these filters." : "No campaigns in this period."}
        </p>
      ) : (
        <>
          <div className="mt-3 space-y-3 sm:hidden">
            {shown.map((row, i) => (
              <article key={row.campaignId ?? i} className="rounded-xl border border-dash-border bg-dash-card p-3 [overflow-wrap:anywhere]">
                <h3 className="font-semibold">{row.name}</h3>
                <p className="mt-1 text-sm text-dash-ink-secondary">ID · {row.campaignId ?? "Not assigned"}</p>
                <dl className="mt-3 text-sm">
                  {columns.map(([label, read]) => (
                    <div key={label} className="grid grid-cols-2 gap-2 border-t border-dash-border py-2">
                      <dt className="text-dash-ink-secondary">{label}</dt>
                      <dd className="text-right font-medium tabular-nums">{read(row)}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            ))}
          </div>
          <div role="region" aria-label="Campaign outcomes" tabIndex={0}
            className="mt-3 hidden max-h-[40rem] overflow-auto rounded-lg border border-dash-border sm:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Campaign-to-revenue outcomes</caption>
              <thead className="sticky top-0 z-10 bg-dash-card">
                <tr>
                  <th scope="col" className="sticky left-0 min-w-48 border-b border-dash-border bg-dash-card p-3">Campaign / ID</th>
                  {columns.map(([label]) => (
                    <th key={label} scope="col" className="min-w-28 border-b border-dash-border p-3">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((row, i) => (
                  <tr key={row.campaignId ?? i} className="border-b border-dash-border">
                    <th scope="row" className="sticky left-0 bg-dash-bg p-3 align-top font-normal">
                      <span className="block max-w-64 [overflow-wrap:anywhere]">{row.name}</span>
                      <span className="mt-1 block max-w-64 break-all text-xs text-dash-ink-secondary">
                        {row.campaignId ?? "Not assigned"}
                      </span>
                    </th>
                    {columns.map(([label, read]) => (
                      <td key={label} className="p-3 align-top tabular-nums">{read(row)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {shown.length < rows.length && (
        <button
          className={`${button} mt-3`}
          type="button"
          onClick={() => setExpanded(true)}
        >
          Show remaining {rows.length - shown.length} campaigns
        </button>
      )}
    </section>
  );
}
