"use client";
import { useEffect, useRef, useState } from "react";
import {
  cohortTemplate,
  parseCohortImport,
  validateImportContext,
  MAX_COHORT_FILE_BYTES,
  type CohortImportContext,
  type CohortImportPreview,
} from "@/lib/experiments/cohort-import";
import type { Outcomes } from "@/lib/experiments/model";
const button =
  "min-h-10 rounded-lg border border-dash-border px-3 py-2 text-xs font-semibold text-dash-accent disabled:opacity-50";
export function CohortOutcomeImport({
  context,
  onApply,
}: {
  context: (element: HTMLElement) => CohortImportContext;
  onApply: (values: Outcomes) => void;
}) {
  const root = useRef<HTMLDetailsElement>(null),
    file = useRef<HTMLInputElement>(null),
    [preview, setPreview] = useState<CohortImportPreview | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [confirmed, setConfirmed] = useState(false),
    generation = useRef(0),
    [applied, setApplied] = useState<CohortImportContext | null>(null);
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form || !applied) return;
    const check = (event: Event) => {
      try {
        if (
          JSON.stringify(validateImportContext(context(root.current!))) ===
          JSON.stringify(applied)
        )
          return;
      } catch {}
      event.preventDefault();
      event.stopPropagation();
      root.current?.setAttribute("open", "");
      root.current?.scrollIntoView({ block: "nearest" });
      setError(
        "The import scope, dates, currency or lag changed after applying. Restore those settings, re-import, or clear imported totals before saving.",
      );
    };
    form.addEventListener("submit", check, true);
    return () => form.removeEventListener("submit", check, true);
  }, [applied, context]);
  const getContext = () => validateImportContext(context(root.current!));
  function template() {
    try {
      setError("");
      const ctx = getContext(),
        blob = new Blob([cohortTemplate(ctx)], {
          type: "text/csv;charset=utf-8",
        }),
        url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download = `nextreport-cohorts-${ctx.period.start}-${ctx.period.end}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to create a template.");
    }
  }
  async function load(selected: File) {
    const current = ++generation.current;
    setPreview(null);
    setConfirmed(false);
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (selected.size > MAX_COHORT_FILE_BYTES)
        throw new Error("Use a cohort summary CSV no larger than 256 KB.");
      const ctx = getContext(),
        csv = await selected.text(),
        value = parseCohortImport(csv, ctx);
      if (generation.current === current) setPreview(value);
    } catch (e) {
      if (generation.current === current)
        setError(e instanceof Error ? e.message : "Unable to read this CSV.");
    } finally {
      if (generation.current === current) setBusy(false);
      if (file.current) file.current.value = "";
    }
  }
  function apply() {
    try {
      if (!preview || !confirmed) return;
      if (JSON.stringify(getContext()) !== JSON.stringify(preview.context))
        throw new Error(
          "The dates, scope, currency or lag changed. Preview the file again before applying.",
        );
      onApply(preview.totals);
      setApplied(preview.context);
      setNotice(
        "Imported totals replaced the form values. Review them, then save the experiment normally. Nothing was submitted automatically.",
      );
      setPreview(null);
      setConfirmed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to apply this import.");
    }
  }
  return (
    <details
      ref={root}
      className="mt-3 min-w-0 rounded-lg border border-dash-border p-3"
    >
      <summary className="cursor-pointer text-sm font-semibold text-dash-accent">
        Import cohort outcomes from CSV
      </summary>
      <p className="mt-2 text-xs">
        Use daily cohort summaries from Zoho, GoHighLevel, HubSpot or a
        spreadsheet. This is a prepared summary format, not a direct CRM
        connection. Raw CRM exports may need aggregation first.
      </p>
      <p className="mt-2 text-xs">
        One row per acquisition day. Count distinct leads/customers once, assign
        revenue to their acquisition cohort, and include outcomes only through
        that day plus the declared lag. Do not include names, emails, phone
        numbers or individual customer records. The file is validated in this
        browser and is not uploaded.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={button} onClick={template}>
          Download this period’s CSV template
        </button>
        <label className={button}>
          Choose cohort CSV
          <input
            ref={file}
            aria-label="Choose cohort CSV"
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            className="mt-2 block w-full max-w-60 text-xs"
            onChange={(e) => {
              const selected = e.currentTarget.files?.[0];
              if (selected) void load(selected);
            }}
          />
        </label>
      </div>
      {busy && (
        <p role="status" className="mt-2 text-xs">
          Validating cohort rows…
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-500">
          {error}
        </p>
      )}
      {preview && (
        <div className="mt-3 text-sm">
          <p className="font-semibold">
            Preview · {preview.rows} cohort days · {preview.context.currency}
          </p>
          <p className="mt-1 break-words">
            {preview.context.scope} · {preview.context.period.start} –{" "}
            {preview.context.period.end} · {preview.context.maturityDays}-day
            lag
          </p>
          <dl className="mt-2 space-y-1">
            {Object.entries(preview.totals).map(([key, value]) => (
              <div className="flex flex-wrap justify-between gap-2" key={key}>
                <dt>{key}</dt>
                <dd>{value ?? "Unknown (one or more days blank)"}</dd>
              </div>
            ))}
          </dl>
          {preview.unknownFields.length > 0 && (
            <p className="mt-2 text-xs">
              A blank on any day keeps that metric unknown; partial totals are
              not presented as complete.
            </p>
          )}
          <label className="mt-3 flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-1"
            />
            I verified distinct cohort counts, fixed observation windows,
            attribution and currency. Replace the existing form values with
            these totals.
          </label>
          <button
            type="button"
            disabled={!confirmed}
            className={`${button} mt-3`}
            onClick={apply}
          >
            Apply preview to form
          </button>
          <button
            type="button"
            className={`${button} ml-2 mt-3`}
            onClick={() => {
              generation.current++;
              setPreview(null);
              setConfirmed(false);
            }}
          >
            Discard preview
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="mt-2 text-sm">
          {notice}
        </p>
      )}
      {applied && (
        <button
          type="button"
          className={`${button} mt-3`}
          onClick={() => {
            onApply({
              leads: null,
              qualified: null,
              customers: null,
              spend: null,
              revenue: null,
            });
            setApplied(null);
            setPreview(null);
            setError("");
            setNotice("Imported totals cleared. Enter values or import again.");
          }}
        >
          Clear imported totals
        </button>
      )}
    </details>
  );
}
