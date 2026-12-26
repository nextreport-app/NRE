"use client";
import { useState } from "react";
import { formatSchedulePeriod } from "@/lib/report-schedules/calendar";
import type { testScheduleSource } from "@/lib/report-schedules/service";

type Result = Awaited<ReturnType<typeof testScheduleSource>>;
export function ScheduleCheck({
  clientId,
  scheduleId,
  monthly = false,
}: {
  clientId: string;
  scheduleId: string;
  monthly?: boolean;
}) {
  const [date, setDate] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function test() {
    if (busy) return;
    setBusy(true);
    setResult(null);
    setError("");
    try {
      const r = await fetch(
        `/api/clients/${encodeURIComponent(clientId)}/report-schedules`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "testSource",
            scheduleId,
            asOf: date || undefined,
          }),
        },
      );
      const body = await r.json();
      if (!r.ok) throw Error(body.error || "Unable to check the data source.");
      setResult(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Try again later.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="mt-4 rounded-xl border border-dash-border px-4">
      <summary className="cursor-pointer py-3 font-semibold text-dash-accent">
        Test schedule
      </summary>
      <p className="text-sm text-dash-ink-secondary">
        Check {monthly ? "the selected sources" : "Meta data"} and saved
        settings as if the schedule ran today, or choose an earlier run date. No
        draft, report credit or email. The schedule stays unchanged.
      </p>
      <div className="my-3 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          Simulated run date (optional)
          <input
            type="date"
            value={date}
            disabled={busy}
            onChange={(e) => {
              setDate(e.target.value);
              setResult(null);
              setError("");
            }}
            className="min-h-11 rounded-xl border border-dash-border bg-dash-bg px-3 text-base"
          />
        </label>
        <button
          type="button"
          onClick={test}
          disabled={busy}
          className="nre-report-action-secondary"
        >
          {busy ? "Checking sources…" : "Check source data"}
        </button>
      </div>
      <div role="status" className="mb-3 space-y-1 break-words text-sm">
        {error && <p>{error}</p>}
        {result && (
          <>
            <strong>
              Source verified · {formatSchedulePeriod(result.period)}
            </strong>
            {result.sources ? (
              <ul>
                {result.sources.map((source) => (
                  <li key={source.label}>
                    {source.label} · {source.metrics} metrics · {source.zone}
                  </li>
                ))}
              </ul>
            ) : (
              <>
                <p>
                  Meta account ending {result.account} · {result.currency} ·{" "}
                  {result.timezone}
                </p>
                <p>
                  {result.campaigns.length} matching campaigns ·{" "}
                  {result.campaigns.join(", ")}
                </p>
                <p>
                  Source rows checked · {result.rows} ·{" "}
                  {new Date(result.checkedAt).toLocaleString()}
                </p>
                {!!result.metrics.length && (
                  <p>Report metrics · {result.metrics.join(", ")}</p>
                )}
                {!!result.missing.length && (
                  <p>
                    Review unavailable metrics · {result.missing.join(", ")}
                  </p>
                )}
              </>
            )}
            <p>Client delivery still requires review, approval and Send.</p>
          </>
        )}
      </div>
    </details>
  );
}
