"use client";
import { useState } from "react";
import Link from "next/link";
import type {
  EvidenceInput,
  EvidenceNote,
} from "@/lib/performance-reports/evidence";

type Client = { id: string; accountName: string };
const button = "nre-report-action-secondary min-h-11";
const field =
  "min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-3 text-base";
export function SaveReportEvidence(props: {
  input: EvidenceInput;
  client?: Client;
}) {
  // A change in the dashboard resets the preview and the client choice.
  return <EvidenceEditor key={JSON.stringify(props)} {...props} />;
}
function EvidenceEditor({
  input,
  client,
}: {
  input: EvidenceInput;
  client?: Client;
}) {
  const [open, setOpen] = useState(false);
  const [clients, setClients] = useState<Client[]>(client ? [client] : []);
  const [clientId, setClientId] = useState(client?.id ?? "");
  const [review, setReview] = useState<{
    id: string;
    note: EvidenceNote;
  } | null>(null);
  const [recommendation, setRecommendation] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const name = clients.find((c) => c.id === clientId)?.accountName;
  const action = {
    SOCIAL: "Save social results",
    COACH: "Save lesson",
    COMPASS: "Save finding",
    CRM: "Save lead quality",
  }[input.kind];
  async function start() {
    setOpen(true);
    if (client) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/report-evidence", { cache: "no-store" });
      if (!r.ok) throw Error();
      const body = await r.json();
      setClients(body.clients);
    } catch {
      setError("Could not load your clients. Close and try again.");
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/report-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input,
          clientId,
          recommendation,
          dueDate: dueDate || null,
          reviewedId: review?.id,
        }),
      });
      const result = await r.json();
      if (!r.ok)
        throw Error(result.error || "Review your selection and try again.");
      if (result.saved) setSaved(result.month);
      else setReview(result);
    } catch (e) {
      setReview(null);
      setError(e instanceof Error ? e.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }
  if (saved)
    return (
      <p role="status" className="mt-3 text-sm">
        Saved privately for {name}. You can choose this section when building the{" "}
        {new Intl.DateTimeFormat("en-GB",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(saved+"-01T12:00:00Z"))} report.{" "}
        <Link
          className="font-semibold text-dash-accent"
          href={`/clients/${encodeURIComponent(clientId)}/reports/monthly/new`}
        >
          Monthly reports →
        </Link>
      </p>
    );
  if (!open)
    return (
      <button type="button" onClick={start} className={button + " mt-2"}>
        {action}
      </button>
    );
  return (
    <fieldset
      disabled={busy}
      className="my-3 min-w-0 space-y-3 rounded-xl border border-dash-border bg-dash-card p-4 text-sm text-dash-ink"
    >
      <legend className="px-2 font-semibold">{action}</legend>
      {client ? (
        <p>Private to {name}</p>
      ) : (
        <label className="block">
          Confirm the client for this profile
          <select
            className={field}
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setReview(null);
            }}
          >
            <option value="">Choose a client</option>
            {clients.map((c) => (
              <option value={c.id} key={c.id}>
                {c.accountName}
              </option>
            ))}
          </select>
        </label>
      )}
      {!client && !clients.length && !busy && !error && (
        <p>Add a client in My Clients first.</p>
      )}
      <label className="block">
        {input.kind === "COACH"
          ? "What you tested and the next test"
          : "Recommended next step"}{" "}
        (optional)
        <input
          className={field}
          maxLength={160}
          value={recommendation}
          onChange={(e) => {
            setRecommendation(e.target.value);
            setReview(null);
          }}
        />
      </label>
      <label className="block">
        Private follow-up date (optional)
        <input
          type="date"
          className={field}
          value={dueDate}
          onChange={(e) => {
            setDueDate(e.target.value);
            setReview(null);
          }}
        />
      </label>
      {review && (
        <div className="space-y-1 break-words">
          <strong>
            {review.note.title} · {name}
          </strong>
          <p>
            {review.note.start} – {review.note.end} · {review.note.zone}
          </p>
          {review.note.rows.map(([k, v], i) => (
            <p key={i}>
              {k} · {v}
            </p>
          ))}
          {review.note.recommendation && (
            <p>Next step · {review.note.recommendation}</p>
          )}
        </div>
      )}
      <p className="text-xs text-dash-ink-secondary">
        Only saved for the selected client. Choose this section again when
        preparing a report. No automatic sharing or reminders.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          className={button}
          type="button"
          disabled={!clientId}
          onClick={submit}
        >
          {busy
            ? "Checking…"
            : review
              ? "Confirm and save privately"
              : "Preview section"}
        </button>
        <button
          className={button}
          type="button"
          onClick={() => {
            setOpen(false);
            setReview(null);
            setClientId(client?.id ?? "");
            setRecommendation("");
            setDueDate("");
          }}
        >
          Cancel
        </button>
      </div>
    </fieldset>
  );
}
