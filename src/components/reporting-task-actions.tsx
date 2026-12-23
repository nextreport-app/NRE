"use client";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
const button =
  "inline-flex min-h-10 items-center justify-center rounded border border-dash-border px-3 py-2 text-sm font-semibold disabled:opacity-50";
export function ReportingTaskActions({
  clientId,
  cycleToken,
  today,
  completionId,
  routineId,
}: {
  clientId: string;
  cycleToken?: string;
  today: string;
  completionId?: string;
  routineId?: string;
}) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [sentOn, setSentOn] = useState(today);
  async function submit() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetchWithTimeout(
        `/api/clients/${encodeURIComponent(clientId)}/${routineId ? "reporting-routines" : "report-reminder"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            completionId
              ? {
                  action: "undo",
                  completionId,
                  ...(routineId ? { routineId } : {}),
                }
              : {
                  action: "done",
                  cycleToken,
                  sentOn,
                  ...(routineId ? { routineId } : {}),
                },
          ),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error ?? "Could not update this task.");
      setNotice(
        completionId
          ? "Completion undone."
          : "Sent recorded. Next reporting date updated.",
      );
      setConfirm(false);
      router.refresh();
    } catch (e) {
      setError(requestErrorMessage(e, "Could not update this task."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      {completionId ? (
        <button
          type="button"
          disabled={busy}
          className={button}
          onClick={() => void submit()}
        >
          {busy ? "Undoing…" : "Undo manual completion"}
        </button>
      ) : !confirm ? (
        <button
          type="button"
          className={button}
          onClick={() => setConfirm(true)}
        >
          ✓ Mark as sent
        </button>
      ) : (
        <div className="max-w-md space-y-3 rounded-lg border border-dash-border bg-dash-bg p-4">
          <p className="text-sm font-semibold">
            Have you sent this report to the client?
          </p>
          <p className="text-xs text-dash-ink-secondary">
            Records a report you already sent and sets the next due date.
          </p>
          <label className="block text-sm">
            Actual sent date
            <input
              aria-label="Actual sent date"
              type="date"
              max={today}
              value={sentOn}
              onChange={(e) => setSentOn(e.target.value)}
              className="mt-1 block min-h-10 w-full rounded border border-dash-border bg-dash-card px-3"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`${button} bg-blue-600 text-[#fff]`}
              disabled={busy || !sentOn}
              onClick={() => void submit()}
            >
              {busy ? "Saving…" : "Yes, report sent"}
            </button>
            <button
              type="button"
              disabled={busy}
              className={button}
              onClick={() => setConfirm(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {notice && (
        <p role="status" className="max-w-xs text-xs text-dash-ink-secondary">
          {notice}{" "}
          <Link className="underline" href={`/reports?${new URLSearchParams({ tab: "todo", view: "completed", client: clientId })}`}>
            Completed tasks
          </Link>
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
