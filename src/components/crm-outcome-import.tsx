"use client";
import { useEffect, useRef, useState } from "react";
import {
  readCrmFile,
  previewCrm,
  suggestCrmColumns,
  MAX_CRM_BYTES,
  type CrmFile,
  type CrmPreview,
} from "@/lib/experiments/crm-import";
import {
  crmMappingSchema,
  sameCrmMapping,
  type CrmMapping,
} from "@/lib/experiments/crm-mapping";
import {
  validateImportContext,
  type CohortImportContext,
} from "@/lib/experiments/cohort-import";
import type { Outcomes } from "@/lib/experiments/model";
const button =
  "min-h-10 rounded-lg border border-dash-border px-3 py-2 text-xs font-semibold text-dash-accent disabled:opacity-50";
const field =
  "mt-1 min-h-10 w-full min-w-0 rounded-lg border border-dash-border bg-dash-bg px-2 py-2 text-sm";
const labels = {
  id: "Stable CRM acquisition record ID",
  acquired: "Acquisition / created date",
  campaign: "Campaign / source ID",
  stage: "Current stage",
  qualified: "First-qualified date",
  won: "First-won date",
  revenue: "Revenue recorded at won (optional)",
  currency: "Revenue currency (required if revenue mapped)",
};
const blankColumns = {
  id: "",
  acquired: "",
  campaign: "",
  stage: "",
  qualified: null,
  won: "",
  revenue: null,
  currency: null,
};
export function CrmOutcomeImport({
  context,
  onApply,
  onClear,
  initialMapping,
  lockedMapping,
}: {
  context: (element: HTMLElement) => CohortImportContext;
  onApply: (outcomes: Outcomes, mapping: CrmMapping) => void;
  onClear: () => void;
  initialMapping?: CrmMapping;
  lockedMapping?: CrmMapping;
}) {
  const root = useRef<HTMLDetailsElement>(null),
    generation = useRef(0),
    fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<CrmFile | null>(null),
    [columns, setColumns] = useState<CrmMapping["columns"]>(
      initialMapping?.columns ?? lockedMapping?.columns ?? blankColumns,
    ),
    [provider, setProvider] = useState<CrmMapping["provider"]>(
      initialMapping?.provider ?? lockedMapping?.provider ?? "generic",
    ),
    [unit, setUnit] = useState<CrmMapping["unit"]>(
      initialMapping?.unit ?? lockedMapping?.unit ?? "lead",
    ),
    [campaignId, setCampaign] = useState(
      initialMapping?.campaignId ?? lockedMapping?.campaignId ?? "",
    ),
    [dateFormat, setFormat] = useState<CrmMapping["dateFormat"]>(
      initialMapping?.dateFormat ?? lockedMapping?.dateFormat ?? "iso",
    ),
    [stages, setStages] = useState<CrmMapping["stages"]>(
      initialMapping?.stages ?? lockedMapping?.stages ?? {},
    ),
    [revenueAtWon, setRevenueAtWon] = useState(
      initialMapping?.revenueAtWon ?? lockedMapping?.revenueAtWon ?? false,
    ),
    [newStage, setNewStage] = useState(""),
    [preview, setPreview] = useState<CrmPreview | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [confirmed, setConfirmed] = useState(false),
    [applied, setApplied] = useState<{
      context: CohortImportContext;
      mapping: CrmMapping;
    } | null>(null);
  const getContext = () => validateImportContext(context(root.current!));
  const getMapping = (ctx: CohortImportContext) => {
    const parsed = crmMappingSchema.safeParse({
      version: 1,
      provider,
      unit,
      columns,
      campaignId: campaignId.trim(),
      currency: ctx.currency,
      dateFormat,
      stages,
      revenueAtWon,
    });
    if (!parsed.success)
      throw Error(
        `Check ${parsed.error.issues[0].path.join(" / ") || "mapping"}: ${parsed.error.issues[0].message}`,
      );
    return parsed.data;
  };
  useEffect(() => {
    if (!applied) return;
    const form = root.current?.closest("form");
    if (!form) return;
    const check = (event: Event) => {
      try {
        const ctx = getContext();
        if (
          JSON.stringify(ctx) === JSON.stringify(applied.context) &&
          sameCrmMapping(getMapping(ctx), applied.mapping)
        )
          return;
      } catch {}
      event.preventDefault();
      event.stopPropagation();
      root.current?.setAttribute("open", "");
      root.current?.scrollIntoView({ block: "nearest" });
      setError(
        "The CRM mapping or experiment context changed after applying. Restore it, preview/apply again, or clear imported outcomes before saving.",
      );
    };
    form.addEventListener("submit", check, true);
    return () => form.removeEventListener("submit", check, true);
    // The mapping controls are included so a later edit cannot keep an old import silently valid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    applied,
    context,
    columns,
    provider,
    unit,
    campaignId,
    dateFormat,
    stages,
    revenueAtWon,
  ]);
  function invalidate() {
    setPreview(null);
    setConfirmed(false);
    setError("");
    setNotice("");
  }
  async function load(selected: File) {
    const version = ++generation.current;
    invalidate();
    setFile(null);
    setBusy(true);
    try {
      if (selected.size > MAX_CRM_BYTES)
        throw Error("Use a CSV no larger than 2 MB.");
      const parsed = readCrmFile(await selected.text());
      if (version !== generation.current) return;
      setFile(parsed);
      if (!initialMapping && !lockedMapping) {
        setColumns({
          ...blankColumns,
          ...suggestCrmColumns(parsed.headers),
        } as CrmMapping["columns"]);
        setStages({});
      }
      setNotice(
        "File loaded locally. Map the fields and classify stage labels before previewing.",
      );
    } catch (e) {
      if (version === generation.current)
        setError(
          e instanceof Error ? e.message : "Unable to read this CRM export.",
        );
    } finally {
      if (version === generation.current) setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  let stageValues: string[] = [];
  let stageWarning = "";
  if (file && columns.stage) {
    const index = file.headers.indexOf(columns.stage);
    if (index >= 0) {
      const values = [...new Set(file.rows.map((row) => row[index].trim()))];
      if (
        values.length > 100 ||
        values.some((v) => v.length > 100 || v.includes("@"))
      )
        stageWarning =
          "This column has too many stage labels or looks like personal data. Choose a current-stage column.";
      else stageValues = values.filter(Boolean);
    }
  }
  const allStages = [
    ...new Set([...Object.keys(stages), ...stageValues]),
  ].sort();
  function makePreview() {
    invalidate();
    try {
      if (!file) throw Error("Choose a CRM CSV first.");
      if (stageWarning) throw Error(stageWarning);
      const ctx = getContext(),
        mapping = getMapping(ctx);
      if (lockedMapping && !sameCrmMapping(mapping, lockedMapping))
        throw Error("Use the saved baseline mapping for comparable outcomes.");
      setPreview(previewCrm(file, mapping, ctx));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check the mapping fields.");
    }
  }
  function apply() {
    try {
      if (!preview || !preview.canApply || !confirmed) return;
      const ctx = getContext(),
        mapping = getMapping(ctx);
      if (
        JSON.stringify(ctx) !== JSON.stringify(preview.context) ||
        !sameCrmMapping(mapping, preview.mapping)
      )
        throw Error("The mapping or scope changed. Create a new preview.");
      if (lockedMapping && !sameCrmMapping(mapping, lockedMapping))
        throw Error("The final mapping must match the baseline.");
      onApply(preview.totals, preview.mapping);
      setApplied({ context: ctx, mapping });
      setPreview(null);
      setConfirmed(false);
      setNotice(
        "CRM outcomes applied. Existing ad spend was kept. Review and save the experiment normally; no raw records were submitted.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to apply this mapping.",
      );
    }
  }
  return (
    <details
      ref={root}
      onKeyDown={(event) => {
        if (
          event.key === "Enter" &&
          event.target instanceof HTMLInputElement &&
          !["file", "checkbox"].includes(event.target.type)
        )
          event.preventDefault();
      }}
      className="nre-crm-import mt-3 min-w-0 rounded-lg border border-dash-border p-3"
    >
      <summary className="cursor-pointer text-sm font-semibold text-dash-accent">
        Map a CRM or spreadsheet export
      </summary>
      <p className="mt-2 text-xs">
        Use one acquisition record per lead or customer, with stable IDs,
        campaign attribution and first milestone dates. Deal line items or
        multiple deals per person must be grouped in the source first. This is a
        local CSV mapper, not a live CRM connection.
      </p>
      <p className="mt-2 text-xs">
        Raw rows and contact details stay in this browser. Only reviewed
        aggregate outcomes and mapping definitions are saved with the
        experiment. No email/name matching or automatic currency conversion.
      </p>
      {lockedMapping && (
        <p className="mt-2 text-xs font-semibold">
          Use the saved baseline mapping and the same exported column names.
        </p>
      )}
      <label className="mt-3 block text-sm">
        CRM export CSV
        <input
          ref={fileInput}
          aria-label="CRM export CSV"
          className="mt-2 block w-full min-w-0 text-xs"
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={(e) => {
            const selected = e.currentTarget.files?.[0];
            if (selected) void load(selected);
          }}
        />
      </label>
      {busy && (
        <p role="status" className="mt-2 text-sm">
          Reading CRM export…
        </p>
      )}
      {file && (
        <>
          <p className="mt-3 text-sm">
            {file.rows.length} rows · {file.headers.length} columns. Extra
            contact fields are ignored.
          </p>
          <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
            <label className="min-w-0 text-sm">
              Export source
              <select
                aria-label="Export source"
                className={field}
                value={provider}
                disabled={!!lockedMapping}
                onChange={(e) => {
                  invalidate();
                  setProvider(e.target.value as CrmMapping["provider"]);
                }}
              >
                {[
                  ["generic", "Spreadsheet / other CRM"],
                  ["zoho", "Zoho"],
                  ["ghl", "GoHighLevel"],
                  ["hubspot", "HubSpot"],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0 text-sm">
              Record unit
              <select
                aria-label="Record unit"
                className={field}
                disabled={!!lockedMapping}
                value={unit}
                onChange={(e) => {
                  invalidate();
                  setUnit(e.target.value as CrmMapping["unit"]);
                }}
              >
                <option value="lead">One lead acquisition record</option>
                <option value="purchase">
                  One customer acquisition record (no lead counts)
                </option>
              </select>
            </label>
            {Object.entries(labels).map(([key, label]) => (
              <label key={key} className="min-w-0 text-sm">
                {label}
                <select
                  aria-label={label}
                  className={field}
                  value={columns[key as keyof typeof columns] ?? ""}
                  disabled={!!lockedMapping}
                  onChange={(e) => {
                    invalidate();
                    const value = e.target.value;
                    setColumns((old) => ({
                      ...old,
                      [key]:
                        value ||
                        (["qualified", "revenue", "currency"].includes(key)
                          ? null
                          : ""),
                    }));
                  }}
                >
                  <option value="">Not mapped</option>
                  {file.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label className="min-w-0 text-sm">
              CRM campaign/source ID for this experiment
              <input
                aria-label="CRM campaign/source ID for this experiment"
                maxLength={200}
                className={field}
                disabled={!!lockedMapping}
                value={campaignId}
                onChange={(e) => {
                  invalidate();
                  setCampaign(e.target.value);
                }}
                placeholder="Exact stable ID, not campaign name"
              />
            </label>
            <label className="min-w-0 text-sm">
              Export date convention
              <select
                aria-label="Export date convention"
                className={field}
                disabled={!!lockedMapping}
                value={dateFormat}
                onChange={(e) => {
                  invalidate();
                  setFormat(e.target.value as CrmMapping["dateFormat"]);
                }}
              >
                <option value="iso">
                  ISO date / timestamp with explicit offset
                </option>
                <option value="utc">UTC YYYY-MM-DD HH:mm[:ss]</option>
                <option value="dmy">Date-only DD/MM/YYYY</option>
                <option value="mdy">Date-only MM/DD/YYYY</option>
              </select>
            </label>
          </div>
          <p className="mt-2 text-xs">
            Confirm column suggestions; provider labels do not infer stage
            meaning. ISO dates are UTC calendar dates. Offset timestamps are
            converted to UTC; ambiguous local timestamps are rejected.
          </p>
          <h5 className="mt-4 text-sm font-semibold">
            Classify current stage labels
          </h5>
          <p className="mt-1 text-xs">
            Milestone dates determine when outcomes count. “Other” uses recorded
            milestone history, so a previously qualified lead is still counted
            if it later moved to another stage.
          </p>
          {stageWarning && (
            <p className="mt-2 text-sm text-red-500">{stageWarning}</p>
          )}
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {allStages.map((stage) => (
              <label key={stage} className="min-w-0 break-words text-sm">
                Stage: {stage}
                <select
                  aria-label={`Classify stage ${stage}`}
                  value={Object.hasOwn(stages, stage) ? stages[stage] : ""}
                  disabled={!!lockedMapping}
                  className={field}
                  onChange={(e) => {
                    invalidate();
                    const value = e.target.value;
                    setStages((old) => {
                      const next = { ...old };
                      if (value)
                        Object.defineProperty(next, stage, {
                          value,
                          enumerable: true,
                          configurable: true,
                          writable: true,
                        });
                      else delete next[stage];
                      return next;
                    });
                  }}
                >
                  <option value="">Choose classification</option>
                  <option value="other">Other current stage</option>
                  <option value="qualified">Qualified</option>
                  <option value="won">Won / customer</option>
                </select>
              </label>
            ))}
          </div>
          {!lockedMapping && (
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 text-xs">
                Additional stage label for future exports
                <input
                  aria-label="Additional stage label"
                  className={field}
                  maxLength={100}
                  value={newStage}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  onChange={(e) => setNewStage(e.target.value)}
                />
              </label>
              <button
                type="button"
                className={button}
                onClick={() => {
                  const value = newStage.trim();
                  if (
                    !value ||
                    value.includes("@") ||
                    Object.keys(stages).length >= 100
                  )
                    return;
                  invalidate();
                  setStages((old) => ({ ...old, [value]: "other" }));
                  setNewStage("");
                }}
              >
                Add stage label
              </button>
            </div>
          )}
          {columns.revenue && (
            <label className="mt-3 flex items-start gap-2 text-xs">
              <input
                className="mt-1"
                type="checkbox"
                checked={revenueAtWon}
                disabled={!!lockedMapping}
                onChange={(e) => {
                  invalidate();
                  setRevenueAtWon(e.target.checked);
                }}
              />
              This is the amount recorded at the first-won milestone, not
              current lifetime value or later recurring revenue. It uses the
              experiment currency. Refunds and later adjustments need
              reconciliation outside this import.
            </label>
          )}
          <button
            type="button"
            className={`${button} mt-3`}
            onClick={makePreview}
          >
            Preview mapped outcomes
          </button>
        </>
      )}
      {preview && (
        <div className="mt-4 text-sm">
          <h5 className="font-bold">Mapping preview</h5>
          <p className="mt-1 break-words">
            {preview.context.scope} · CRM source ID {preview.mapping.campaignId}{" "}
            · {preview.context.period.start} – {preview.context.period.end} ·{" "}
            {preview.context.maturityDays}-day lag · {preview.context.currency}
          </p>
          <dl className="mt-2 grid gap-2 sm:grid-cols-2">
            {Object.entries(preview.counts).map(([key, value]) => (
              <div key={key} className="flex justify-between gap-2">
                <dt>
                  {
                    (
                      {
                        rows: "Source rows",
                        duplicates: "Exact duplicate rows ignored",
                        conflicts: "Conflicting CRM IDs",
                        unattributed: "No campaign attribution",
                        otherCampaign: "Other campaign",
                        outsidePeriod: "Outside acquisition period",
                        immature: "Still maturing",
                        matched: "Matched mature records",
                      } as Record<string, string>
                    )[key]
                  }
                </dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 font-semibold">Mapped outcomes</p>
          <dl className="mt-1 space-y-1">
            {(["leads", "qualified", "customers", "revenue"] as const).map(
              (key) => (
                <div className="flex justify-between gap-2" key={key}>
                  <dt>{key}</dt>
                  <dd>{preview.totals[key] ?? "Unknown / not supplied"}</dd>
                </div>
              ),
            )}
          </dl>
          <p className="mt-2 text-xs">
            Ad spend is not summed from CRM rows and will stay unchanged in the
            form. Revenue is milestone value, not proof of realized cash or
            profit. Only mature matched records contribute; excluded and
            unmatched records are shown separately.
          </p>
          {preview.issues.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">
              {preview.issues.map((issue, i) => (
                <li key={i}>
                  {issue.row ? `CSV row ${issue.row}: ` : ""}
                  {issue.message}
                </li>
              ))}
            </ul>
          )}
          {!preview.canApply && (
            <p role="alert" className="mt-3 text-sm text-red-500">
              Cannot apply this preview. Resolve mapping/conflict issues and
              ensure the whole selected period has matured and includes matched
              records.{" "}
              {preview.issueCount > 20
                ? `${preview.issueCount} issues found; first 20 shown.`
                : ""}
            </p>
          )}
          <label className="mt-3 flex items-start gap-2 text-xs">
            <input
              className="mt-1"
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I verified this source ID corresponds to the experiment, each ID
            represents one acquisition record, the export covers all selected
            cohort days, and first milestone dates/value reflect the same fixed
            observation window. Replace the CRM outcome fields while preserving
            ad spend.
          </label>
          <button
            type="button"
            disabled={!preview.canApply || !confirmed}
            className={`${button} mt-3`}
            onClick={apply}
          >
            Apply CRM outcomes
          </button>
        </div>
      )}
      {applied && (
        <button
          type="button"
          className={`${button} mt-3`}
          onClick={() => {
            onClear();
            setApplied(null);
            setPreview(null);
            setConfirmed(false);
            setNotice("Imported CRM outcomes cleared; ad spend was kept.");
            setError("");
          }}
        >
          Clear CRM outcomes
        </button>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-500">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm">
          {notice}
        </p>
      )}
    </details>
  );
}
