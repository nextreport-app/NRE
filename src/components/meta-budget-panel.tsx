"use client";
import { SettingsSectionIcon } from "./settings-section-icon";
import { useCallback, useEffect, useState } from "react";
import {
  budgetSourcePresentation,
  budgetWindow,
  type BudgetSnapshot,
} from "@/lib/budget-monitor-facts";
interface BudgetView {
  budget: number | null;
  approvedBudget?: number | null;
  source?: "meta" | "approved";
  currency: string;
  timezone: string;
  enabled: boolean;
  emailEnabled: boolean;
  tolerance: number;
  linked: boolean;
  snapshot: BudgetSnapshot | null;
  asOf: number;
}
const button =
  "rounded-xl border border-dash-border px-4 py-2 text-sm font-medium disabled:opacity-50";
export function MetaBudgetPanel(
  props: Parameters<typeof MetaBudgetPanelView>[0],
) {
  return <MetaBudgetPanelView key={props.clientId} {...props} />;
}
function MetaBudgetPanelView({
  clientId,
  revision,
  onActivity,
  disabled,
  onUpdated,
}: {
  clientId: string;
  revision?: string;
  onActivity?: (busy: boolean) => void;
  disabled: boolean;
  onUpdated: () => Promise<void>;
}) {
  const [view, setView] = useState<BudgetView | null>(null),
    [budgetDraft, setBudgetDraft] = useState<string | null>(null),
    [toleranceDraft, setToleranceDraft] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    onActivity?.(busy);
    return () => onActivity?.(false);
  }, [busy, onActivity]);
  const url = `/api/clients/${encodeURIComponent(clientId)}/budget-monitor`;
  const load = useCallback(async () => {
    const r = await fetch(url, { cache: "no-store" });
    const data = await r.json();
    if (!r.ok) throw Error(data.error ?? "Budget settings could not load.");
    return data as BudgetView;
  }, [url]);
  useEffect(() => {
    let mounted = true;
    const refresh = () =>
      void load()
        .then((data) => {
          if (mounted) {
            setView(data);
            setError("");
          }
        })
        .catch(() => {
          if (mounted) setError("Budget settings could not load. Try again.");
        });
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      mounted = false;
      window.removeEventListener("focus", refresh);
    };
  }, [load, revision]);
  async function save(body: object, method: "POST" | "PATCH" = "POST") {
    const previousView = view;
    const settingsChange = "enabled" in body && "emailEnabled" in body;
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
      const r = await fetch(
        method === "PATCH"
          ? `/api/clients/${encodeURIComponent(clientId)}`
          : url,
        {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const data = await r.json();
      if (!r.ok) throw Error(data.error ?? "Budget update failed.");
      setView(await load());
      await onUpdated();
      if (data.snapshot?.error) throw Error(data.snapshot.error);
      if (method === "PATCH") {
        setBudgetDraft(null);
        setToleranceDraft(null);
      } else if ("tolerance" in body) setToleranceDraft(null);
      setNotice(
        "action" in body && body.action === "check"
          ? "Budget updated."
          : "Saved. Sync now to refresh your plan.",
      );
    } catch (e) {
      if (settingsChange) setView(await load().catch(() => previousView));
      setError(e instanceof Error ? e.message : "Budget update failed.");
    } finally {
      setBusy(false);
    }
  }
  const blocked = busy || disabled;
  const money = (n: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: view?.currency ?? "USD",
    }).format(n);
  const snapshot = view?.snapshot,
    facts = snapshot?.facts;
  const stale =
    !!snapshot &&
    ((view?.asOf ?? 0) - Date.parse(snapshot.checkedAt) >= 26 * 3600000 ||
      Date.parse(snapshot.checkedAt) > (view?.asOf ?? 0));
  const windowNow = budgetWindow(
    view?.timezone ?? "UTC",
    new Date(view?.asOf ?? 0),
  );
  const alert =
    facts && view?.budget
      ? budgetSourcePresentation(
          facts,
          view.budget,
          view.currency,
          windowNow.days - windowNow.completedDays,
          view.source === "meta",
          snapshot?.metaBudget?.alertReady ?? true,
        )
      : null;
  const fresh = !!snapshot && !snapshot.error && !stale;
  const critical = fresh && alert?.tone === "critical";
  const warning = fresh && alert?.tone === "warning";
  const plan = view?.budget ?? snapshot?.metaBudget?.target ?? null;
  const spent = snapshot?.monthSpend ?? facts?.spent ?? null;
  const learning =
    view?.source === "meta" &&
    !!snapshot?.metaBudget &&
    !snapshot.metaBudget.alertReady;
  const status = snapshot?.error
    ? "Spend check needs attention"
    : stale
      ? "Saved figures · sync to refresh"
      : snapshot?.metaBudget && plan === null
        ? "Set a monthly target in Budget settings"
        : learning
          ? view?.enabled
            ? "Learning your spending pace"
            : "Enable tracking for daily budget checks"
          : (alert?.title ??
            (plan
              ? "Sync to check spending pace"
              : "Sync to load your budget"));
  return (
    <section
      id={`meta-budget-${clientId}`}
      tabIndex={-1}
      aria-label="Budget alerts"
      className="nre-budget-panel mt-6 scroll-mt-6 rounded-2xl border border-dash-border bg-dash-bg p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-3 text-lg font-semibold text-dash-ink">
            <SettingsSectionIcon kind="budget" />
            Budget &amp; pacing
          </h3>
          <p className="mt-1 text-sm text-dash-ink-secondary">
            Track your Meta ad account’s monthly spend.
          </p>
        </div>
        {view && (
          <button
            type="button"
            className={`${button} nre-budget-sync`}
            disabled={blocked || !view.linked}
            onClick={() => void save({ action: "check" })}
          >
            {busy ? "Updating…" : "Sync now"}
          </button>
        )}
      </div>
      {!view && !error && (
        <p role="status" className="mt-3 text-sm">
          Loading budget settings…
        </p>
      )}
      {view && (
        <>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              ["Spent this month", spent === null ? "—" : money(spent)],
              [
                view.source === "meta"
                  ? "Monthly plan · estimate"
                  : "Monthly target",
                plan === null ? "—" : money(plan),
              ],
              [
                "Projected month-end",
                facts?.projected == null
                  ? "Not enough data"
                  : money(facts.projected),
              ],
            ].map(([label, value]) => (
              <div
                key={label}
                className="min-w-0 rounded-xl border border-dash-border bg-dash-card p-3 sm:p-4"
              >
                <p className="text-xs text-dash-ink-secondary">{label}</p>
                <p className="mt-1 break-words text-xl font-semibold tracking-tight text-dash-ink">
                  {value}
                </p>
              </div>
            ))}
          </div>
          <div
            className={`mt-3 rounded-xl border px-3 py-3 text-sm ${critical ? "border-red-400/40 bg-red-400/5" : warning ? "border-amber-400/40 bg-amber-400/5" : "border-dash-border"}`}
            role={critical || warning ? "alert" : undefined}
          >
            <p className="font-semibold">{status}</p>
            {learning && fresh && view.enabled && plan !== null && (
              <p className="mt-1 text-xs text-dash-ink-secondary">
                Budget alerts start after enough stable daily checks.
              </p>
            )}
            {fresh && !learning && alert && (critical || warning) && (
              <p className="mt-1 text-sm text-dash-ink-secondary">
                {alert.description}
              </p>
            )}
            {facts && (
              <div className="mt-3">
                <div className="mb-1 flex justify-between gap-2 text-xs text-dash-ink-secondary">
                  <span>{fresh ? "Plan used" : "Plan used · saved check"}</span>
                  <span>{facts.usedPercent.toFixed(1)}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Monthly target used"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, Math.max(0, facts.usedPercent))}
                  aria-valuetext={`${facts.usedPercent.toFixed(1)}% of monthly target used`}
                  className="h-1.5 overflow-hidden rounded-full bg-dash-card"
                >
                  <div
                    className={`h-full rounded-full ${critical ? "bg-red-400" : warning ? "bg-amber-400" : "bg-blue-500"}`}
                    style={{
                      width: `${Math.min(100, Math.max(0, facts.usedPercent))}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 accent-dash-accent"
                disabled={blocked || (!view.enabled && !view.linked)}
                ref={(node) => {
                  if (node)
                    node.indeterminate = view.enabled && !view.emailEnabled;
                }}
                title={
                  view.enabled && !view.emailEnabled
                    ? "Tracking is active; click to enable budget emails."
                    : undefined
                }
                checked={view.enabled && view.emailEnabled}
                onChange={(e) =>
                  void save({
                    action: "settings",
                    enabled: e.target.checked,
                    emailEnabled: e.target.checked,
                  })
                }
              />
              Budget tracking &amp; email alerts
            </label>
            <span className="text-xs text-dash-ink-secondary">
              {view.source === "meta"
                ? "Using Meta budgets"
                : "Using your monthly target"}
            </span>
          </div>
          {!view.linked && (
            <p className="text-xs text-dash-ink-secondary">
              Connect Meta Ads to sync budgets and enable alerts.
            </p>
          )}
          {snapshot && (
            <p className="mt-1 text-xs text-dash-ink-secondary">
              {fresh ? "Updated" : "Saved check"}{" "}
              {new Intl.DateTimeFormat("en-US", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: view.timezone,
              }).format(new Date(snapshot.checkedAt))}
            </p>
          )}
          {snapshot?.metaBudgetError && (
            <p role="status" className="mt-2 text-sm">
              {snapshot.metaBudgetError}
            </p>
          )}
          {snapshot?.error && snapshot.error !== error && (
            <p role="alert" className="mt-2 text-sm text-dash-error">
              {snapshot.error}
            </p>
          )}
          {snapshot?.emailError && (
            <p role="alert" className="mt-2 text-sm text-dash-error">
              {snapshot.emailError}
            </p>
          )}
          <details className="mt-4 border-t border-dash-border pt-3">
            <summary className="cursor-pointer text-sm font-semibold">
              Budget settings
            </summary>
            <p className="mt-2 text-xs text-dash-ink-secondary">
              Optional: use your own approved monthly target instead of the Meta
              estimate. This never changes Meta settings.
            </p>
            <form
              className="mt-4 flex scroll-mt-24 flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const amount = Number(
                  budgetDraft ??
                    view.approvedBudget ??
                    (view.source === "meta" ? null : view.budget),
                );
                if (!Number.isFinite(amount) || amount <= 0) {
                  setError("Enter a positive monthly budget.");
                  return;
                }
                void save({ monthlyBudget: amount }, "PATCH");
              }}
            >
              <label className="text-sm">
                Monthly target ({view.currency})
                <input
                  id="client-monthly-budget-input"
                  aria-label="Approved monthly budget"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  disabled={blocked}
                  value={
                    budgetDraft ??
                    ((view.approvedBudget ??
                      (view.source === "meta" ? null : view.budget)) == null
                      ? ""
                      : String(view.approvedBudget ?? view.budget))
                  }
                  onChange={(e) => setBudgetDraft(e.target.value)}
                  className="nre-budget-amount mt-2 block w-full rounded-xl border border-dash-border bg-dash-bg px-3 py-2 sm:w-56"
                />
              </label>
              <button
                className={button}
                disabled={blocked || budgetDraft === null}
              >
                Save target
              </button>
            </form>

            {view.source !== "meta" && (
              <button
                type="button"
                className={`${button} mt-3`}
                disabled={blocked}
                onClick={() =>
                  void save({
                    action: "settings",
                    enabled: view.enabled,
                    emailEnabled: view.emailEnabled,
                    useMetaBudgets: true,
                  })
                }
              >
                Use Meta budgets instead
              </button>
            )}
            {!!view.budget && (
              <details className="mt-4 border-t border-dash-border pt-3">
                <summary className="cursor-pointer text-sm">
                  Alert tolerance · {money(view.tolerance)}
                </summary>
                <form
                  className="mt-3 flex flex-wrap items-end gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const n = Number(toleranceDraft);
                    if (
                      !toleranceDraft?.trim() ||
                      !Number.isFinite(n) ||
                      n < 0 ||
                      n > view.budget!
                    ) {
                      setError(
                        "Enter a tolerance between zero and the approved budget.",
                      );
                      return;
                    }
                    void save({
                      action: "settings",
                      enabled: view.enabled,
                      emailEnabled: view.emailEnabled,
                      tolerance: n,
                    });
                  }}
                >
                  <label className="text-sm">
                    Allowed budget difference ({view.currency})
                    <input
                      aria-label="Budget alert tolerance"
                      type="number"
                      min="0"
                      max={view.budget}
                      step="0.01"
                      required
                      disabled={blocked}
                      value={toleranceDraft ?? String(view.tolerance)}
                      onChange={(e) => setToleranceDraft(e.target.value)}
                      className="mt-2 block w-40 rounded-xl border border-dash-border bg-dash-bg px-3 py-2"
                    />
                  </label>
                  <button
                    className={button}
                    disabled={blocked || toleranceDraft === null}
                  >
                    Save tolerance
                  </button>
                </form>
              </details>
            )}
          </details>
          {snapshot?.metaBudget && (
            <details className="mt-3 border-t border-dash-border pt-3">
              <summary className="cursor-pointer text-sm font-semibold">
                Plan details &amp; sources ({snapshot.metaBudget.rows.length})
              </summary>
              <div className="mt-3 space-y-2 text-xs text-dash-ink-secondary">
                <p>
                  Current daily budgets:{" "}
                  <strong>{money(snapshot.metaBudget.daily)}/day</strong>. The
                  monthly plan is an estimate, not a spending cap.
                </p>
                <p>
                  Observed since {snapshot.metaBudget.observedFrom}. Earlier
                  days use actual spend; future days assume current settings
                  continue. Scheduled start/end dates count as whole days.
                </p>
                {!!snapshot.metaBudget.lifetime && (
                  <p>
                    Lifetime budgets: {money(snapshot.metaBudget.lifetime)}. Use
                    a monthly target for reliable monthly alerts.
                  </p>
                )}
                {learning && (
                  <p>
                    Automatic alerts need at least three stable completed days
                    and consecutive observations.
                  </p>
                )}
                {snapshot.metaBudget.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
                {snapshot.metaBudget.target !== null && (
                  <p>
                    Expected through yesterday:{" "}
                    {money(
                      snapshot.metaBudget.baselineSpend +
                        Object.entries(snapshot.metaBudget.allocations)
                          .filter(([day]) => day < windowNow.today)
                          .reduce((sum, [, amount]) => sum + amount, 0),
                    )}
                    . Needed per remaining day:{" "}
                    {money(
                      Math.max(
                        0,
                        snapshot.metaBudget.target - (snapshot.monthSpend ?? 0),
                      ) /
                        (windowNow.days - windowNow.completedDays),
                    )}
                    .
                  </p>
                )}
                <ul className="divide-y divide-dash-border">
                  {snapshot.metaBudget.rows.map((row) => (
                    <li
                      className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2"
                      key={row.id}
                    >
                      <span className="min-w-0 break-words">
                        {row.name} · {row.level}
                      </span>
                      <span className="shrink-0 font-semibold text-dash-ink">
                        {row.daily
                          ? `${money(row.daily)}/day`
                          : `${money(row.lifetime)} lifetime`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          )}
        </>
      )}
      {!view && error && (
        <button
          type="button"
          disabled={blocked}
          className={`${button} mt-3`}
          onClick={() =>
            void load()
              .then((data) => {
                setView(data);
                setError("");
              })
              .catch(() =>
                setError("Budget settings could not load. Try again."),
              )
          }
        >
          Retry budget settings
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
