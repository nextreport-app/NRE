"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CrmOutcomeImport } from "./crm-outcome-import";
import type { CrmMapping } from "@/lib/experiments/crm-mapping";
import { CohortOutcomeImport } from "./cohort-outcome-import";
import type { CohortImportContext } from "@/lib/experiments/cohort-import";
import {
  METRICS,
  createSchema,
  planSchema,
  patchSchema,
  evaluate,
  outcomeWarnings,
  formatMetric,
  earliestReview,
  type ExperimentScope,
  type Experiment,
  type Outcomes,
} from "@/lib/experiments/model";
import type { PerformanceDecision } from "@/lib/performance-decisions/model";
export interface ExperimentSeed {
  decision: PerformanceDecision;
  source: string;
  current: string;
  previous: string;
}
const inputClass =
  "mt-1 min-h-10 w-full min-w-0 rounded-lg border border-dash-border bg-dash-bg px-3 py-2 text-sm text-dash-ink";
const buttonClass =
  "min-h-10 rounded-lg border border-dash-border px-3 py-2 text-sm font-semibold text-dash-accent disabled:opacity-50";
const primaryClass =
  "nre-experiment-primary min-h-10 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const emptyOutcomes: Outcomes = {
  leads: null,
  qualified: null,
  customers: null,
  spend: null,
  revenue: null,
};
function query(scope: ExperimentScope) {
  return new URLSearchParams(scope).toString();
}
async function request(
  method: string,
  body?: unknown,
  scope?: ExperimentScope,
  cursor?: string,
) {
  const response = await fetch(
    `/api/performance-experiments${method === "GET" ? `?${query(scope!)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}` : ""}`,
    {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  const value = await response
    .json()
    .catch(() => ({ error: "Unable to read experiments. Retry." }));
  if (!response.ok)
    throw new Error(
      value.error ??
        "Could not save. Your input has been kept; retry or reload experiments.",
    );
  return value;
}
export function ExperimentWorkspace({
  scope,
  seed,
  currency,
  onCancel,
}: {
  scope: ExperimentScope;
  seed: ExperimentSeed | null;
  currency?: string;
  onCancel: () => void;
}) {
  const [open, setOpen] = useState(!!seed),
    [rows, setRows] = useState<Experiment[]>([]),
    [loaded, setLoaded] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [hasMore, setHasMore] = useState(false),
    [cursor, setCursor] = useState<string | null>(null),
    [revision, setRevision] = useState(0);
  const scopeKey = query(scope),
    details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (seed) {
      details.current?.setAttribute("open", "");
      details.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [seed]);
  useEffect(() => {
    if (!open && !seed) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setError("");
      void request("GET", undefined, scope)
        .then((value) => {
          if (!controller.signal.aborted) {
            setRows(value.experiments);
            setLoaded(true);
            setHasMore(value.hasMore);
            setCursor(value.nextCursor ?? null);
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
    // scopeKey is a canonical representation of the scope object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, !!seed, scopeKey, revision]);
  async function older() {
    if (!cursor || loading) return;
    setLoading(true);
    setError("");
    try {
      const value = await request("GET", undefined, scope, cursor);
      setRows((old) => [
        ...old,
        ...value.experiments.filter(
          (r: Experiment) => !old.some((v) => v.id === r.id),
        ),
      ]);
      setHasMore(value.hasMore);
      setCursor(value.nextCursor ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load history.");
    } finally {
      setLoading(false);
    }
  }
  function updated(row: Experiment) {
    setRows((old) =>
      [row, ...old.filter((r) => r.id !== row.id)].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    );
  }
  return (
    <details
      ref={details}
      open={open || !!seed}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="mt-5 rounded-xl border border-dash-border bg-dash-bg p-3 sm:p-4"
    >
      <summary className="cursor-pointer font-semibold text-dash-accent">
        Experiments &amp; business outcomes
      </summary>
      <p className="mt-3 text-sm">
        Turn a recommendation into a saved plan, then compare qualified leads or
        revenue after the test. Plans are shared across your signed-in devices
        for this data source.
      </p>
      <p className="mt-2 text-xs text-dash-ink-secondary">
        Business outcomes are entered by you, not fetched from a CRM. Use
        aggregate counts only, with the same cohort definition, attribution and
        currency in both periods. Do not paste customer names or contact
        details.
      </p>
      {seed && (
        <PlanForm
          key={seed.decision.id}
          scope={scope}
          seed={seed}
          currency={currency}
          onCancel={onCancel}
          onSaved={(row) => {
            updated(row);
            onCancel();
          }}
        />
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-500">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={loading}
        className={`${buttonClass} mt-3`}
        onClick={() => setRevision((n) => n + 1)}
      >
        {loading ? "Loading experiments…" : "Reload experiments"}
      </button>
      {loaded && !rows.length && (
        <p className="mt-3 text-sm">
          No recorded experiments for this data source. Use “Plan an experiment”
          on a current recommendation to begin.
        </p>
      )}
      {hasMore && <p className="mt-2 text-xs">More history is available.</p>}
      <div className="mt-3 space-y-3">
        {rows.map((row) => (
          <ExperimentCard
            key={`${row.id}:${row.version}`}
            row={row}
            scope={scope}
            onSaved={updated}
          />
        ))}
      </div>
      {hasMore && cursor && (
        <button
          type="button"
          disabled={loading}
          className={`${buttonClass} mt-3`}
          onClick={() => void older()}
        >
          Load older experiments
        </button>
      )}
    </details>
  );
}
function OutcomesFields({
  prefix,
  defaults = emptyOutcomes,
  importContext,
  crmMapping,
  lockedMapping,
  onCrmMapping,
}: {
  prefix: string;
  defaults?: Outcomes;
  importContext: (element: HTMLElement) => CohortImportContext;
  crmMapping?: CrmMapping;
  lockedMapping?: CrmMapping;
  onCrmMapping?: (mapping: CrmMapping | undefined) => void;
}) {
  const [values, setValues] = useState(() =>
    Object.fromEntries(
      Object.entries(defaults).map(([key, value]) => [
        key,
        value === null ? "" : String(value),
      ]),
    ),
  );
  const [csvKey, setCsvKey] = useState(0),
    [crmKey, setCrmKey] = useState(0);
  return (
    <>
      <CrmOutcomeImport
        key={`crm:${crmKey}`}
        context={importContext}
        initialMapping={crmMapping}
        lockedMapping={lockedMapping}
        onApply={(outcomes, mapping) => {
          setValues((old) => ({
            ...old,
            ...Object.fromEntries(
              Object.entries(outcomes)
                .filter(([key]) => key !== "spend")
                .map(([key, value]) => [
                  key,
                  value === null ? "" : String(value),
                ]),
            ),
          }));
          onCrmMapping?.(mapping);
          setCsvKey((n) => n + 1);
        }}
        onClear={() => {
          setValues((old) => ({
            ...old,
            leads: "",
            qualified: "",
            customers: "",
            revenue: "",
          }));
          onCrmMapping?.(undefined);
          setCsvKey((n) => n + 1);
        }}
      />
      <CohortOutcomeImport
        key={`csv:${csvKey}`}
        context={importContext}
        onApply={(outcomes) => {
          onCrmMapping?.(undefined);
          setCrmKey((n) => n + 1);
          setValues(
            Object.fromEntries(
              Object.entries(outcomes).map(([key, value]) => [
                key,
                value === null ? "" : String(value),
              ]),
            ),
          );
        }}
      />
      <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
        {Object.entries({
          leads: "Leads in this cohort",
          qualified: "Qualified leads from those leads",
          customers: "Customers in the same acquisition cohort",
          spend: "Spend (same currency)",
          revenue: "Revenue from those customers (same currency)",
        }).map(([key, label]) => (
          <label key={key} className="min-w-0 text-sm">
            {label}
            <input
              className={inputClass}
              name={`${prefix}${key}`}
              type="number"
              min="0"
              max={key === "spend" || key === "revenue" ? 1e12 : 1e9}
              step={key === "spend" || key === "revenue" ? "0.01" : "1"}
              value={values[key]}
              onChange={(e) =>
                setValues((old) => ({ ...old, [key]: e.target.value }))
              }
            />
          </label>
        ))}
      </div>
    </>
  );
}
function readOutcomes(data: FormData, prefix: string): Outcomes {
  const get = (key: string) => {
    const v = String(data.get(prefix + key) ?? "").trim();
    return v === "" ? null : Number(v);
  };
  return {
    leads: get("leads"),
    qualified: get("qualified"),
    customers: get("customers"),
    spend: get("spend"),
    revenue: get("revenue"),
  };
}
function PlanForm({
  scope,
  seed,
  currency,
  onCancel,
  onSaved,
  existing,
}: {
  scope: ExperimentScope;
  seed?: ExperimentSeed;
  currency?: string;
  onCancel: () => void;
  onSaved: (row: Experiment) => void;
  existing?: Experiment;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    id = useRef(""),
    p = existing?.plan;
  const [crmMapping, setCrmMapping] = useState<CrmMapping | undefined>(
    p?.crmMapping,
  );
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget),
      get = (key: string) => String(data.get(key) ?? "").trim();
    const plan = {
      title: get("title"),
      scopeDescription: get("scopeDescription"),
      change: get("change"),
      definition: get("definition"),
      dataSource: get("dataSource"),
      currency: get("currency").toUpperCase(),
      metric: get("metric"),
      targetPct: Number(get("targetPct")),
      maturityDays: Number(get("maturityDays")),
      baselinePeriod: { start: get("baselineStart"), end: get("baselineEnd") },
      testPeriod: { start: get("testStart"), end: get("testEnd") },
      baseline: readOutcomes(data, "baseline"),
      ...(crmMapping ? { crmMapping } : {}),
      brief: p?.brief ?? {
        observation: seed!.decision.observation,
        suggestion: seed!.decision.experiment,
        source: seed!.source,
        current: seed!.current,
        previous: seed!.previous,
      },
    };
    const parsed = planSchema.safeParse(plan);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!id.current) id.current = crypto.randomUUID();
      const payload = existing
        ? {
            action: "revise",
            id: existing.id,
            version: existing.version,
            scope,
            plan: parsed.data,
          }
        : createSchema.parse({ id: id.current, scope, plan: parsed.data });
      const result = await request(existing ? "PATCH" : "POST", payload);
      onSaved(result.experiment);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={(e) => void save(e)}
      className="mt-4 min-w-0 rounded-xl border border-blue-400/40 p-3 sm:p-4"
    >
      <h4 className="font-bold">
        {existing ? "Revise planned experiment" : "Plan an experiment"}
      </h4>
      <p className="mt-2 text-xs">
        Confirm your own scope and baseline. The dashboard suggestion is a
        hypothesis; saving this plan does not change a campaign or launch a
        test.
      </p>
      <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="min-w-0 text-sm">
          Experiment name
          <input
            className={inputClass}
            name="title"
            maxLength={160}
            required
            defaultValue={p?.title ?? seed?.decision.title}
          />
        </label>
        <label className="min-w-0 text-sm">
          Campaign, page or audience being tested
          <input
            className={inputClass}
            name="scopeDescription"
            maxLength={1000}
            required
            defaultValue={p?.scopeDescription ?? seed?.decision.scope}
          />
        </label>
        <label className="min-w-0 text-sm sm:col-span-2">
          One change to test
          <textarea
            className={inputClass}
            name="change"
            maxLength={2000}
            required
            defaultValue={p?.change ?? seed?.decision.experiment}
          />
        </label>
        <label className="min-w-0 text-sm sm:col-span-2">
          Outcome definition and attribution
          <textarea
            className={inputClass}
            name="definition"
            maxLength={2000}
            required
            defaultValue={p?.definition}
            placeholder="Define a lead, qualification, customer and revenue. Use leads acquired in each period and give both cohorts the same time to mature. Note control group and other changes."
          />
        </label>
        <label className="min-w-0 text-sm">
          Where these business outcomes come from
          <input
            className={inputClass}
            name="dataSource"
            maxLength={500}
            required
            defaultValue={p?.dataSource}
            placeholder="e.g. CRM report and invoice ledger"
          />
        </label>
        <label className="min-w-0 text-sm">
          Single reporting currency (3-letter code)
          <input
            className={inputClass}
            name="currency"
            minLength={3}
            maxLength={3}
            pattern="[A-Za-z]{3}"
            required
            defaultValue={p?.currency ?? currency ?? ""}
            placeholder="e.g. USD"
          />
        </label>
        <label className="min-w-0 text-sm">
          Primary success metric
          <select
            name="metric"
            className={inputClass}
            defaultValue={p?.metric ?? "qualifiedRate"}
          >
            {Object.entries(METRICS).map(([key, value]) => (
              <option key={key} value={key}>
                {value.label} ({value.lower ? "lower" : "higher"} is better)
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 text-sm">
          Target improvement (%)
          <input
            className={inputClass}
            name="targetPct"
            type="number"
            min="1"
            max="500"
            required
            defaultValue={p?.targetPct ?? 10}
          />
        </label>
        {(
          ["baselineStart", "baselineEnd", "testStart", "testEnd"] as const
        ).map((key, i) => (
          <label key={key} className="min-w-0 text-sm">
            {
              ["Baseline starts", "Baseline ends", "Test starts", "Test ends"][
                i
              ]
            }{" "}
            (UTC)
            <input
              className={inputClass}
              name={key}
              type="date"
              required
              defaultValue={
                p
                  ? i < 2
                    ? p.baselinePeriod[i === 0 ? "start" : "end"]
                    : p.testPeriod[i === 2 ? "start" : "end"]
                  : undefined
              }
            />
          </label>
        ))}
        <label className="min-w-0 text-sm">
          Outcome lag after test ends (days)
          <input
            className={inputClass}
            name="maturityDays"
            type="number"
            min="0"
            max="365"
            required
            defaultValue={p?.maturityDays ?? 7}
          />
        </label>
      </div>
      <p className="mt-3 text-sm font-semibold">
        Baseline business outcomes · entered by you
      </p>
      <p className="mt-1 text-xs">
        Leave unknown values blank; enter 0 only when verified. Include counts
        needed for the chosen metric. For purchase cohorts, customer counts can
        stand alone without lead counts. Revenue / spend also needs customer
        counts for sample checks. Spend must cover the same acquisition cohort.
      </p>
      <OutcomesFields
        prefix="baseline"
        defaults={p?.baseline}
        crmMapping={crmMapping}
        onCrmMapping={setCrmMapping}
        importContext={(element) => {
          const data = new FormData(element.closest("form")!);
          return {
            period: {
              start: String(data.get("baselineStart") ?? ""),
              end: String(data.get("baselineEnd") ?? ""),
            },
            scope: String(data.get("scopeDescription") ?? ""),
            currency: String(data.get("currency") ?? "").toUpperCase(),
            maturityDays: Number(data.get("maturityDays")),
          };
        }}
      />
      <p className="mt-3 text-xs">
        The baseline must already have finished its declared outcome lag. Use
        equal, non-overlapping periods of completed days and preferably matching
        weekdays. After starting, the plan and baseline lock. Record and run the
        actual change separately in your marketing tools.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-500">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button disabled={busy} className={primaryClass}>
          {busy ? "Saving…" : "Save plan"}
        </button>
        <button
          disabled={busy}
          type="button"
          className={buttonClass}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
function ExperimentCard({
  row,
  scope,
  onSaved,
}: {
  row: Experiment;
  scope: ExperimentScope;
  onSaved: (row: Experiment) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [mode, setMode] = useState<"view" | "edit" | "complete" | "stop">("view"),
    [outcomeCrmMapping, setOutcomeCrmMapping] = useState<
      CrmMapping | undefined
    >();
  async function action(payload: unknown) {
    const parsed = patchSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const value = await request("PATCH", parsed.data);
      onSaved(value.experiment);
      setMode("view");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  const utcToday = new Date().toISOString().slice(0, 10);
  const p = row.plan,
    result = row.outcome ? evaluate(p, row.outcome) : null;
  return (
    <details className="min-w-0 rounded-lg border border-dash-border p-3">
      <summary className="cursor-pointer break-words text-sm font-semibold">
        {p.title} · {row.status}
        {result ? ` · ${result.label}` : ""}
      </summary>
      <p className="mt-3 break-words text-sm">{p.scopeDescription}</p>
      <p className="mt-2 text-sm">
        <strong>Change:</strong> {p.change}
      </p>
      <p className="mt-2 text-sm">
        <strong>Primary metric:</strong> {METRICS[p.metric].label}; target{" "}
        {p.targetPct}% {METRICS[p.metric].lower ? "reduction" : "increase"}.
      </p>
      <p className="mt-2 text-sm">
        Baseline {p.baselinePeriod.start} – {p.baselinePeriod.end}; test{" "}
        {p.testPeriod.start} – {p.testPeriod.end} (UTC). Review from{" "}
        {earliestReview(p)} after {p.maturityDays} days of outcome lag.
      </p>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm">
        <strong>Definition:</strong> {p.definition}
      </p>
      <p className="mt-2 break-words text-sm">
        <strong>Outcome source:</strong> {p.dataSource} · user-entered ·{" "}
        {p.currency}.
      </p>
      {(p.crmMapping?.columns.revenue ||
        row.outcomeCrmMapping?.columns.revenue) && (
        <p className="mt-3 text-xs">
          CRM values here are amounts recorded at the first-won milestone. They
          may be booked value rather than realized cash revenue; reconcile
          refunds and later changes separately.
        </p>
      )}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="mb-2 text-left font-semibold">
            Business outcome evidence
          </caption>
          <thead>
            <tr>
              <th>Outcome</th>
              <th>Baseline</th>
              <th>Test cohort</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries({
              leads: "Leads",
              qualified: "Qualified leads",
              customers: "Customers",
              spend: `Spend (${p.currency})`,
              revenue: `Revenue (${p.currency})`,
            }).map(([key, label]) => (
              <tr key={key}>
                <th className="py-1 font-normal">{label}</th>
                <td>{p.baseline[key as keyof Outcomes] ?? "Unknown"}</td>
                <td>
                  {row.outcome?.[key as keyof Outcomes] ?? "Not recorded"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {result && (
        <div className="mt-3 rounded-lg border border-blue-400/40 p-3 text-sm">
          <p className="font-bold">{result.label}</p>
          <p className="mt-1">
            {formatMetric(p.metric, result.before, p.currency)} →{" "}
            {formatMetric(p.metric, result.after, p.currency)}
            {result.changePct !== null
              ? ` (${result.changePct > 0 ? "+" : ""}${result.changePct.toFixed(1)}% relative change)`
              : ""}
          </p>
          {outcomeWarnings(p, row.outcome!).map((warning) => (
            <p
              key={warning}
              className="mt-2 font-semibold text-amber-600 dark:text-amber-400"
            >
              {warning}
            </p>
          ))}
          <p className="mt-2">
            This is an observed before/after comparison, not proof of causation
            or a significance test. Review seasonality, traffic mix, tracking
            and other changes. Meeting a revenue / spend target does not
            establish profitability.
          </p>
          <p className="mt-2 text-xs">
            Screening floor: 20 leads and 5 qualified leads per cohort; win rate
            needs 20 qualified leads and 5 customers; cost per customer and
            revenue / spend need 5 customers. These floors do not establish
            statistical reliability.
          </p>
        </div>
      )}
      {row.notes && (
        <p className="mt-2 whitespace-pre-wrap break-words text-sm">
          <strong>Learning / context:</strong> {row.notes}
        </p>
      )}
      {(p.crmMapping || row.outcomeCrmMapping) && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer">CRM mapping contract</summary>
          {(
            [
              ["Baseline", p.crmMapping],
              ["Test outcome", row.outcomeCrmMapping],
            ] as const
          ).map(
            ([label, mapping]) =>
              mapping && (
                <div key={label} className="mt-2 break-words">
                  <p>
                    {label}: {mapping.provider} · {mapping.unit} records ·
                    source ID {mapping.campaignId} · {mapping.currency}
                  </p>
                  <p>
                    Acquisition ID: {mapping.columns.id}; created:{" "}
                    {mapping.columns.acquired}; qualification:{" "}
                    {mapping.columns.qualified ?? "not mapped"}; won:{" "}
                    {mapping.columns.won}.
                  </p>
                  <p>
                    Stages:{" "}
                    {Object.entries(mapping.stages)
                      .map(([name, kind]) => `${name}: ${kind}`)
                      .join("; ")}
                  </p>
                  <p>
                    Only mapping definitions and aggregates are saved. A mapping
                    is not proof of source accuracy or causal impact.
                  </p>
                </div>
              ),
          )}
        </details>
      )}
      <details className="mt-3 text-xs">
        <summary className="cursor-pointer">
          Original recommendation context
        </summary>
        <p className="mt-2 break-words">
          {p.brief.source} · {p.brief.current} versus {p.brief.previous}
        </p>
        <p className="mt-2">{p.brief.observation}</p>
        <p className="mt-2">{p.brief.suggestion}</p>
      </details>
      {mode === "edit" && (
        <PlanForm
          existing={row}
          scope={scope}
          onCancel={() => setMode("view")}
          onSaved={onSaved}
        />
      )}
      {(mode === "complete" || mode === "stop") && (
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            void action({
              action: mode,
              id: row.id,
              version: row.version,
              scope,
              notes: String(d.get("notes") ?? ""),
              ...(mode === "complete"
                ? {
                    outcome: readOutcomes(d, "outcome"),
                    ...(outcomeCrmMapping
                      ? { crmMapping: outcomeCrmMapping }
                      : {}),
                    outcomesFinal: d.get("final") === "on",
                  }
                : {}),
            });
          }}
        >
          {mode === "complete" && (
            <>
              <p className="text-sm font-semibold">
                Final test-cohort outcomes · entered by you
              </p>
              <OutcomesFields
                prefix="outcome"
                crmMapping={outcomeCrmMapping}
                lockedMapping={p.crmMapping}
                onCrmMapping={setOutcomeCrmMapping}
                importContext={() => ({
                  period: p.testPeriod,
                  scope: p.scopeDescription,
                  currency: p.currency,
                  maturityDays: p.maturityDays,
                })}
              />
              <label className="mt-3 flex items-start gap-2 text-sm">
                <input type="checkbox" required name="final" className="mt-1" />
                I verified these aggregates use the same scope, currency,
                definition and equal outcome-maturation time as the baseline.
                The test period and outcome lag are complete.
              </label>
            </>
          )}
          <label className="mt-3 block text-sm">
            {mode === "stop"
              ? "Why stop?"
              : "What did you learn? Include other changes and limitations."}
            <textarea
              name="notes"
              maxLength={2000}
              required
              className={inputClass}
            />
          </label>
          <p className="mt-2 text-xs">
            Finalized outcomes are locked to preserve this record. Verify your
            figures before saving.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button disabled={busy} className={primaryClass}>
              {busy
                ? "Saving…"
                : mode === "stop"
                  ? "Stop experiment"
                  : "Save final outcomes"}
            </button>
            <button
              disabled={busy}
              type="button"
              className={buttonClass}
              onClick={() => setMode("view")}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {row.status === "planned" && utcToday !== p.testPeriod.start && (
        <p className="mt-3 text-xs">
          Mark started on the planned start date. Revise dates if needed, then
          reload experiments.
        </p>
      )}
      {row.status === "running" && utcToday < earliestReview(p) && (
        <p className="mt-3 text-xs">
          Final outcomes unlock on {earliestReview(p)} (UTC), after the test and
          outcome lag. Reload experiments then.
        </p>
      )}
      {mode === "view" &&
        (row.status === "planned" || row.status === "running") && (
          <div className="mt-3 flex flex-wrap gap-2">
            {row.status === "planned" ? (
              <>
                <button
                  disabled={busy}
                  type="button"
                  className={buttonClass}
                  onClick={() => setMode("edit")}
                >
                  Revise plan
                </button>
                <button
                  disabled={busy || utcToday !== p.testPeriod.start}
                  type="button"
                  className={primaryClass}
                  onClick={() =>
                    void action({
                      action: "start",
                      id: row.id,
                      version: row.version,
                      scope,
                    })
                  }
                >
                  Mark as started
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={utcToday < earliestReview(p)}
                className={primaryClass}
                onClick={() => {
                  setOutcomeCrmMapping(undefined);
                  setMode("complete");
                }}
              >
                Record final outcomes
              </button>
            )}
            <button
              disabled={busy}
              type="button"
              className={buttonClass}
              onClick={() => setMode("stop")}
            >
              Stop experiment
            </button>
          </div>
        )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-500">
          {error}
        </p>
      )}
    </details>
  );
}
