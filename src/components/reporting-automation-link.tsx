"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { cadenceLabel } from "@/lib/report-schedules/cadence";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
type Data = {
  cycleToken: string;
  source: string;
  reportType: string;
  current: { scheduleId: string; version: string } | null;
  schedules: {
    id: string;
    cadence: string;
    intervalDays?: number;
    enabled: boolean;
    nextRunAt: string;
  }[];
};
const button =
  "inline-flex min-h-10 items-center rounded border border-dash-border px-3 py-2 text-sm font-semibold disabled:opacity-50";
export function ReportingAutomationLink({
  clientId,
  routineId,
}: {
  clientId: string;
  routineId?: string;
}) {
  const router = useRouter(),
    id = useId(),
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [data, setData] = useState<Data | null>(null),
    [selected, setSelected] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const endpoint = `/api/clients/${encodeURIComponent(clientId)}/routine-automation`;
  async function load() {
    setOpen(true);
    setBusy(true);
    setError("");
    setNotice("");
    setData(null);
    try {
      const r = await fetchWithTimeout(
          `${endpoint}${routineId ? `?routineId=${encodeURIComponent(routineId)}` : ""}`,
          { cache: "no-store" },
        ),
        d = await r.json();
      if (!r.ok) throw Error(d.error ?? "Could not load automations.");
      setData(d);
      setSelected(d.current?.scheduleId ?? "");
    } catch (e) {
      setError(requestErrorMessage(e, "Could not load automations. Check your connection and retry."));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!data || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetchWithTimeout(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            routineId,
            scheduleId: selected || null,
            expectedCycleToken: data.cycleToken,
            expectedVersion: data.current?.version ?? null,
          }),
        }),
        d = await r.json();
      if (!r.ok) throw Error(d.error ?? "Could not save the link.");
      setOpen(false);
      setNotice(
        selected
          ? "Automation linked. Drafts still need review and an explicit send."
          : "Automation unlinked. The task keeps its due dates.",
      );
      router.refresh();
    } catch (e) {
      setError(requestErrorMessage(e, "Could not confirm the link. Reload to check its status."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={busy}
        className={button}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => (open ? setOpen(false) : void load())}
      >
        {open ? "Close automatic drafts" : "Link automatic drafts"}
      </button>
      <div id={id}>
        {open && (
          <section className="mt-3 space-y-3 rounded-lg border border-dash-border p-4">
            <h3 className="font-semibold">Automatic drafts for this task</h3>
            <p className="text-sm text-dash-ink-secondary">
              Link one of this client’s matching automations. It prepares drafts
              on its own schedule and keeps this task’s due dates unchanged. Each
              draft still needs review and approval.
            </p>
            {busy && !data && <p role="status">Loading…</p>}
            {data && (
              <>
                <label className="block text-sm font-medium">
                  Draft automation
                  <select
                    disabled={busy}
                    value={selected}
                    onChange={(e) => setSelected(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded border border-dash-border bg-dash-bg px-3 py-2"
                  >
                    <option value="">Manual preparation · no link</option>
                    {data.current &&
                      !data.schedules.some(
                        (s) => s.id === data.current!.scheduleId,
                      ) && (
                        <option disabled value={data.current.scheduleId}>
                          Current link needs review
                        </option>
                      )}
                    {data.schedules.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.intervalDays ? `Every ${s.intervalDays} ${s.intervalDays === 1 ? "day" : "days"}` : cadenceLabel(s.cadence)} ·{" "}
                        {s.enabled ? "active" : "paused"}
                      </option>
                    ))}
                  </select>
                </label>
                {!data.schedules.length && (
                  <p className="text-sm text-dash-ink-secondary">
                    {data.source === "META"
                      ? "No matching automation yet. Set one up for this report format in Automation settings."
                      : "Set up a monthly draft for this Google source in Automate reports. Link it to a monthly task for the previous calendar month."}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className={`${button} bg-blue-600 text-[#fff]`}
                    onClick={() => void save()}
                  >
                    {busy ? "Saving…" : "Save automation link"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className={button}
                    onClick={() => void load()}
                  >
                    Reload link
                  </button>
                </div>
              </>
            )}
            <Link
              className="inline-flex min-h-10 items-center text-sm underline"
              href={`/clients/${encodeURIComponent(clientId)}/schedules`}
            >
              Automation settings
            </Link>
            {error && (
              <p
                role="alert"
                className="text-sm text-red-600 dark:text-red-300"
              >
                {error}
              </p>
            )}
          </section>
        )}
      </div>
      {notice && (
        <p role="status" className="mt-2 text-sm text-dash-ink-secondary">
          {notice}
        </p>
      )}
    </div>
  );
}
