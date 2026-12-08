"use client";
import { useCallback, useEffect, useState } from "react";
import { SettingsSectionIcon } from "./settings-section-icon";
import {
  budgetAlertPresentation,
  budgetWindow,
  type BudgetSnapshot,
} from "@/lib/budget-monitor-facts";
import { usePerformanceCache } from "./performance-cache-provider";
import { PERFORMANCE_DATA_EVENT } from "@/lib/performance-jobs";
interface BudgetView {
  approvedBudget: number | null;
  budget: number | null;
  currency: string;
  timezone: string;
  enabled: boolean;
  emailEnabled: boolean;
  tolerance: number;
  linked: boolean;
  snapshot: BudgetSnapshot | null;
  asOf: number;
  refreshing?: boolean;
  adsManagerUrl?: string | null;
}
export function MetaBudgetPanel({
  clientId,
  revision,
  disabled,
  onUpdated,
  onActivity,
}: {
  clientId: string;
  revision?: string;
  disabled: boolean;
  onUpdated: () => Promise<void>;
  onActivity?: (busy: boolean) => void;
}) {
  const [view, setView] = useState<BudgetView | null>(null),
    [draft, setDraft] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const cache = usePerformanceCache();
  const url = `/api/clients/${encodeURIComponent(clientId)}/budget-monitor`;
  const load = useCallback(async () => {
    const data = await cache.read<BudgetView>(url, true);
    setView(data);
    return data;
  }, [url, cache]);
  useEffect(() => {
    const refresh = () => void load().catch((e) => setError(e.message));
    refresh();
    const updated = (e: Event) => {
      if (
        (e as CustomEvent).detail?.owner === cache.owner &&
        (e as CustomEvent).detail?.key?.startsWith(`budget:${clientId}:`)
      )
        refresh();
    };
    window.addEventListener(PERFORMANCE_DATA_EVENT, updated);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener(PERFORMANCE_DATA_EVENT, updated);
      window.removeEventListener("focus", refresh);
    };
  }, [load, revision, cache, clientId]);
  useEffect(() => {
    onActivity?.(busy);
    return () => onActivity?.(false);
  }, [busy, onActivity]);
  async function save(body: object) {
    if ("enabled" in body && "emailEnabled" in body)
      setView((current) =>
        current
          ? {
              ...current,
              enabled: !!body.enabled,
              emailEnabled: !!body.emailEnabled,
            }
          : current,
      );
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok)
        throw Error(result.error ?? "Budget could not be updated.");
      if (result.snapshot?.error) throw Error(result.snapshot.error);
      setDraft(null);
      let updated = await load();
      if (
        updated.linked &&
        "action" in body &&
        (body.action === "target" ||
          (body.action === "settings" && "enabled" in body && body.enabled)) &&
        (!updated.snapshot ||
          updated.snapshot.error ||
          Date.now() - Date.parse(updated.snapshot.checkedAt) > 5 * 60000)
      ) {
        const synced = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "check" }),
        });
        const sync = await synced.json();
        if (!synced.ok || sync.snapshot?.error)
          throw Error(
            sync.error ??
              sync.snapshot?.error ??
              "Settings saved. Retry the Meta sync.",
          );
        updated = await load();
      }
      await onUpdated();
      setNotice(
        "action" in body && body.action === "check"
          ? "Spend and budget settings synced from Meta."
          : "Budget settings saved.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Budget could not be updated.");
      await load().catch(() => {});
      await onUpdated().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  const blocked = busy || disabled,
    cap = view?.approvedBudget ?? null,
    snapshot = view?.snapshot,
    now = new Date(view?.asOf ?? 0),
    windowNow = budgetWindow(view?.timezone ?? "UTC", now),
    facts = snapshot?.facts,
    plan = snapshot?.metaBudget;
  const spent = snapshot?.monthSpend ?? facts?.spent,
    remaining = cap && spent !== undefined ? Math.max(0, cap - spent) : null,
    daysLeft = windowNow.days - windowNow.completedDays;
  const fresh =
    !!snapshot &&
    !snapshot.error &&
    snapshot.month === windowNow.month &&
    Date.parse(snapshot.checkedAt) <= now.getTime() &&
    now.getTime() - Date.parse(snapshot.checkedAt) < 26 * 3600000;
  const alert =
    cap && facts
      ? budgetAlertPresentation(facts, cap, view?.currency ?? "USD", daysLeft)
      : null;
  const money = (n: number | null | undefined) =>
    n == null
      ? "—"
      : new Intl.NumberFormat("en", {
          style: "currency",
          currency: view?.currency ?? "USD",
        }).format(n);
  return (
    <section
      id={`meta-budget-${clientId}`}
      tabIndex={-1}
      aria-label="Budget and pacing"
      className="nre-budget-panel mt-6 scroll-mt-24 rounded-2xl border border-dash-border bg-dash-bg p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-3 text-lg font-semibold">
            <SettingsSectionIcon kind="budget" />
            Budget &amp; pacing
          </h3>
          <p className="mt-1 text-sm text-dash-ink-secondary">
            Meta supplies actual spend and daily budgets. Your client supplies
            the approved monthly limit.
          </p>
        </div>
        {view && (
          <button
            type="button"
            className="min-h-11 rounded-xl border border-dash-border bg-dash-card px-4 text-sm font-semibold disabled:opacity-50"
            disabled={blocked || !view.linked || view.refreshing}
            onClick={() => void save({ action: "check" })}
          >
            {busy || view.refreshing ? "Syncing…" : "Sync from Meta"}
          </button>
        )}
      </div>
      {!view && !error && (
        <p role="status" className="mt-4 text-sm">
          Loading budget and spend…
        </p>
      )}
      {view && (
        <>
          <form
            className="mt-5 rounded-xl border border-dash-border bg-dash-card p-4"
            onSubmit={(e) => {
              e.preventDefault();
              const value = Number(draft ?? cap);
              if (
                !(draft ?? String(cap ?? "")).trim() ||
                !Number.isFinite(value) ||
                value <= 0
              ) {
                setError("Enter the client-approved monthly limit.");
                return;
              }
              void save({ action: "target", monthlyBudget: value });
            }}
          >
            <label className="text-sm font-semibold">
              Client-approved monthly ad spend limit ({view.currency})
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={draft ?? (cap === null ? "" : String(cap))}
                onChange={(e) => setDraft(e.target.value)}
                className="mt-2 block min-h-11 w-full max-w-sm rounded-xl border border-dash-border bg-dash-bg px-3"
                placeholder="e.g. 3000"
              />
            </label>
            <p className="mt-2 text-xs text-dash-ink-secondary">
              This is your client’s approval, not a budget imported from Meta.
              It repeats each calendar month until changed; spend resets on the
              first in {view.timezone}.
            </p>
            <button
              className="mt-3 min-h-11 rounded-xl bg-dash-accent px-4 text-sm font-semibold text-white disabled:opacity-50"
              disabled={blocked || draft === null || Number(draft) === cap}
            >
              Save monthly limit
            </button>
          </form>
          <p className="mt-4 text-sm font-semibold">
            {new Intl.DateTimeFormat("en", {
              month: "long",
              year: "numeric",
              timeZone: view.timezone,
            }).format(now)}{" "}
            · Account-wide spend, independent of the performance date range
          </p>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Spent this month · Meta", money(spent)],
              ["Active daily budgets · Meta", money(plan?.daily)],
              ["Remaining approved budget", money(remaining)],
              ["Projected month-end spend", money(facts?.projected)],
            ].map(([label, value]) => (
              <div
                key={label}
                className="min-w-0 rounded-xl border border-dash-border bg-dash-card p-4"
              >
                <dt className="text-xs text-dash-ink-secondary">{label}</dt>
                <dd className="mt-2 break-words text-xl font-semibold">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          {cap && spent !== undefined && (
            <div className="mt-4">
              <p className="text-sm">
                {money(cap)} approved · {((spent / cap) * 100).toFixed(1)}% used
                {remaining !== null
                  ? ` · ${money(remaining / daysLeft)} per remaining day on average`
                  : ""}
              </p>
              <div
                role="progressbar"
                aria-label="Monthly approved limit used"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, (spent / cap) * 100)}
                className="mt-2 h-2 overflow-hidden rounded-full bg-dash-card"
              >
                <div
                  className="h-full bg-blue-600"
                  style={{ width: `${Math.min(100, (spent / cap) * 100)}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-dash-ink-secondary">
                Remaining days include today. This allowance does not change
                your Meta budgets.
              </p>
            </div>
          )}
          {fresh && alert && (
            <div
              className={`mt-4 rounded-xl border p-4 ${alert.tone === "critical" ? "border-red-300 bg-red-50" : alert.tone === "warning" ? "border-amber-300 bg-amber-50" : "border-dash-border bg-dash-card"}`}
              role={alert.tone !== "neutral" ? "alert" : undefined}
            >
              <p className="font-semibold">{alert.title}</p>
              <p className="mt-1 text-sm">{alert.description}</p>
            </div>
          )}
          {!cap && (
            <p className="mt-4 text-sm font-medium">
              Set the approved monthly limit, then enable monitoring to receive
              pacing alerts.
            </p>
          )}
          <p className="mt-3 text-xs text-dash-ink-secondary">
            {snapshot?.projectionBasis === "meta-settings"
              ? "Forecast uses actual spend plus the remaining schedule at current Meta daily budgets. Delivery and future budget changes can alter the outcome."
              : "Forecast uses completed-day actual spend when daily settings cannot confirm a full remaining schedule."}{" "}
            Lifetime budgets are shown separately and are not treated as monthly
            approvals.
          </p>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={view.enabled}
                disabled={blocked || (!view.enabled && (!view.linked || !cap))}
                onChange={(e) =>
                  void save({
                    action: "settings",
                    enabled: e.target.checked,
                    emailEnabled: view.emailEnabled,
                  })
                }
              />
              Monitor monthly budget
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={view.emailEnabled}
                disabled={blocked || !view.enabled || !cap}
                onChange={(e) =>
                  void save({
                    action: "settings",
                    enabled: view.enabled,
                    emailEnabled: e.target.checked,
                  })
                }
              />
              Email pacing alerts
            </label>
          </div>
          <p className="text-xs text-dash-ink-secondary">
            Daily checks flag projected overspend, significant underspend and
            approaching limits. Critical actual overspend alerts remain active
            while monitoring is on.
          </p>
          {!!plan?.rows.length && (
            <details className="mt-4 rounded-xl border border-dash-border bg-dash-card p-3">
              <summary className="cursor-pointer text-sm font-semibold">
                Synced campaign and ad-set budgets
              </summary>
              <ul className="mt-2 divide-y divide-dash-border">
                {plan.rows.map((row) => (
                  <li
                    key={`${row.level}:${row.id}`}
                    className="flex flex-wrap justify-between gap-2 py-2 text-sm"
                  >
                    <span className="break-words">
                      {row.name} · {row.level}
                    </span>
                    <span>
                      {row.lifetime
                        ? `${money(row.lifetime)} lifetime`
                        : `${money(row.daily)} / day`}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {cap && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm">
                Allowed spend variance · {money(view.tolerance)}
              </summary>
              <form
                className="mt-2 flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget),
                    tolerance = Number(form.get("tolerance"));
                  if (
                    !Number.isFinite(tolerance) ||
                    tolerance < 0 ||
                    tolerance > cap
                  ) {
                    setError(
                      "Variance must be between zero and the monthly limit.",
                    );
                    return;
                  }
                  void save({
                    action: "settings",
                    enabled: view.enabled,
                    emailEnabled: view.emailEnabled,
                    tolerance,
                  });
                }}
              >
                <label className="text-sm">
                  Variance ({view.currency})
                  <input
                    name="tolerance"
                    type="number"
                    min="0"
                    max={cap}
                    step="any"
                    required
                    defaultValue={view.tolerance}
                    key={view.tolerance}
                    className="mt-1 block min-h-11 w-36 rounded-xl border border-dash-border bg-dash-card px-3"
                  />
                </label>
                <button
                  disabled={blocked}
                  className="min-h-11 rounded-xl border border-dash-border px-3 text-sm"
                >
                  Save variance
                </button>
              </form>
            </details>
          )}
          {snapshot && (
            <p className="mt-3 text-xs text-dash-ink-secondary">
              {fresh ? "Updated" : "Saved check"}{" "}
              {new Intl.DateTimeFormat("en", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: view.timezone,
              }).format(new Date(snapshot.checkedAt))}{" "}
              · {view.timezone}
            </p>
          )}
          {snapshot && !fresh && !snapshot.error && (
            <p className="mt-2 text-sm">
              Saved figures need a new sync before you act on them.
            </p>
          )}
          {snapshot?.metaBudgetError && (
            <p className="mt-2 text-sm">{snapshot.metaBudgetError}</p>
          )}
          {snapshot?.error && (
            <p role="alert" className="mt-2 text-sm text-dash-error">
              {snapshot.error}
            </p>
          )}
          {snapshot?.emailError && (
            <p role="alert" className="mt-2 text-sm text-dash-error">
              {snapshot.emailError}
            </p>
          )}
          {!view.linked && (
            <p className="mt-3 text-sm">
              Link this client’s Meta ad account to sync spend and daily
              settings.
            </p>
          )}
          {view.adsManagerUrl && (
            <a
              className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-dash-accent"
              href={view.adsManagerUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Review budgets in Meta Ads Manager ↗
            </a>
          )}
        </>
      )}
      {!view && error && (
        <button
          type="button"
          className="mt-3 min-h-11 rounded-xl border border-dash-border px-4 text-sm"
          onClick={() => {
            setError("");
            void load().catch((e) => setError(e.message));
          }}
        >
          Retry budget data
        </button>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-dash-error">
          {error}
        </p>
      )}
    </section>
  );
}
