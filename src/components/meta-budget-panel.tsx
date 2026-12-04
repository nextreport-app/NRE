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
  campaignAlerts,
}: {
  campaignAlerts?: React.ReactNode;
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
          ? "Spend check updated."
          : "Budget settings saved. Sync budgets & spend to load current Meta settings.",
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
  return (
    <section
      id={`meta-budget-${clientId}`}
      tabIndex={-1}
      aria-label="Budget alerts"
      className="mt-6 scroll-mt-6 rounded-2xl border border-dash-border bg-dash-bg p-4 sm:p-5"
    >
      <h3 className="flex items-center gap-3 text-lg font-semibold text-dash-ink">
        <SettingsSectionIcon kind="budget" />
        Budget &amp; pacing
      </h3>
      <p className="mt-1 text-sm text-dash-ink-secondary">
        Whole linked Meta ad account. Sync budgets automatically, or set an
        approved monthly target. Monitoring never changes your Meta settings.
      </p>
      {!view && !error && (
        <p role="status" className="mt-3 text-sm">
          Loading budget settings…
        </p>
      )}
      {view && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
            <span className="rounded-full bg-blue-100 px-3 py-1 font-semibold text-blue-800">
              {view.source === "meta"
                ? "Using Meta budgets"
                : "Using approved monthly target"}
            </span>
            {view.source !== "meta" && (
              <button
                type="button"
                className={button}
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
                Remove approved target & use Meta budgets
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-dash-ink-secondary">
            Daily background checks while monitoring is enabled. Sync now for
            current settings. Meta daily budgets can vary in delivery; these are
            planning estimates.
          </p>
          {snapshot?.metaBudgetError && (
            <p role="status" className="mt-2 text-sm">
              {snapshot.metaBudgetError}
            </p>
          )}
          {snapshot?.metaBudget && (
            <div className="mt-3 rounded-xl border border-dash-border bg-dash-card p-3 text-sm">
              <p className="font-semibold">
                Meta budget settings · {money(snapshot.metaBudget.daily)}/day
              </p>
              {snapshot.monthSpend !== undefined && (
                <p className="mt-1">
                  Spent this month: {money(snapshot.monthSpend)}
                </p>
              )}
              <p className="mt-1">
                Monthly plan:{" "}
                {snapshot.metaBudget.target === null
                  ? "Needs an approved target"
                  : money(snapshot.metaBudget.target)}{" "}
                · Estimate, not a spending cap.
              </p>
              <p className="mt-1 text-xs">
                Observed since {snapshot.metaBudget.observedFrom}. Earlier days
                use actual spend; future days assume these settings continue.
                Scheduled start/end days are counted as whole days.
              </p>
              {!!snapshot.metaBudget.lifetime && (
                <p className="mt-1">
                  Lifetime budgets: {money(snapshot.metaBudget.lifetime)}. Set
                  an approved monthly target for reliable monthly alerts.
                </p>
              )}
              {snapshot.metaBudget.warnings.map((w) => (
                <p key={w} className="mt-1">
                  {w}
                </p>
              ))}
              {view.source === "meta" && !snapshot.metaBudget.alertReady && (
                <p className="mt-1">
                  Automatic alerts are learning: at least three stable completed
                  days and consecutive observations are needed.
                </p>
              )}
              {snapshot.metaBudget.target !== null && (
                <p className="mt-2">
                  Expected spend through yesterday:{" "}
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
              <details className="mt-2">
                <summary className="cursor-pointer">
                  Budget sources ({snapshot.metaBudget.rows.length})
                </summary>
                <ul className="mt-2 space-y-1">
                  {snapshot.metaBudget.rows.map((row) => (
                    <li key={row.id}>
                      {row.name} · {row.level} ·{" "}
                      {row.daily
                        ? `${money(row.daily)}/day`
                        : `${money(row.lifetime)} lifetime`}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}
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
              Optional approved monthly target ({view.currency})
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
              Save approved target
            </button>
          </form>
          <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 accent-dash-accent"
                disabled={blocked || (!view.enabled && !view.linked)}
                ref={(node) => {
                  if (node)
                    node.indeterminate = view.enabled && !view.emailEnabled;
                }}
                title={
                  view.enabled && !view.emailEnabled
                    ? "Tracking is active; warning emails are off. Click to enable all budget alerts."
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
              Budget tracking &amp; email alerts (warnings and overspend)
            </label>
          </div>
          {!view.linked && (
            <p className="mt-2 text-xs text-dash-ink-secondary">
              {"Connect Meta Ads to enable alerts."}
            </p>
          )}
          {campaignAlerts}
          <div className="mt-3">
            {
              <button
                type="button"
                className={button}
                disabled={blocked || !view.linked}
                onClick={() => void save({ action: "check" })}
              >
                {busy ? "Updating…" : "Sync budgets & spend"}
              </button>
            }
          </div>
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
          {view.enabled && (
            <div
              role={critical || warning ? "alert" : undefined}
              className={`mt-4 rounded-xl border p-4 ${critical ? "border-red-400/30 border-l-4 border-l-red-400 bg-dash-card" : warning ? "border-amber-400/30 border-l-4 border-l-amber-400 bg-dash-card" : "border-dash-border bg-dash-bg"}`}
            >
              {(critical || warning) && (
                <p
                  className={`mb-2 text-xs font-bold uppercase tracking-wider ${critical ? "text-red-400" : "text-amber-400"}`}
                >
                  {critical
                    ? "Critical budget alert"
                    : facts?.alertable
                      ? "Budget warning"
                      : "Budget notice"}
                </p>
              )}
              <p
                className={`text-base font-semibold ${critical ? "text-red-400" : warning ? "text-amber-400" : ""}`}
              >
                {snapshot?.error
                  ? "Spend check needs attention"
                  : stale
                    ? "Refresh to review current spend"
                    : facts
                      ? alert?.title
                      : snapshot?.metaBudget
                        ? "An approved target is needed for monthly pacing"
                        : "Sync budgets & spend to load your plan"}
              </p>
              {alert && (
                <p
                  className={`mt-2 text-sm font-medium ${critical ? "text-red-400" : "text-dash-ink-secondary"}`}
                >
                  {fresh
                    ? alert.description
                    : `Last saved check: ${alert.description}`}
                </p>
              )}
              {facts && (
                <div className="mt-4">
                  <div className="mb-2 flex justify-between text-xs">
                    <span>Budget used</span>
                    <span
                      className={
                        critical
                          ? "font-semibold text-red-400"
                          : "text-dash-ink-secondary"
                      }
                    >
                      {facts.usedPercent.toFixed(1)}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Monthly target used"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.min(
                      100,
                      Math.max(0, facts.usedPercent),
                    )}
                    aria-valuetext={`${facts.usedPercent.toFixed(1)}% of monthly target used`}
                    className="h-2 overflow-hidden rounded-full bg-dash-card"
                  >
                    <div
                      className={`h-full rounded-full ${critical ? "bg-red-400" : warning ? "bg-amber-400" : "bg-blue-400"}`}
                      style={{
                        width: `${Math.min(100, Math.max(0, facts.usedPercent))}%`,
                      }}
                    />
                  </div>
                </div>
              )}
              {facts && (
                <dl className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
                  {[
                    [
                      view.source === "meta"
                        ? "Meta-based plan"
                        : "Approved budget",
                      money(view.budget!),
                    ],
                    ["Spent this month", money(facts.spent)],
                    ["Remaining", money(facts.remaining)],
                    [
                      "Projected month-end",
                      facts.projected == null
                        ? "Not enough data"
                        : money(facts.projected),
                    ],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-dash-ink-secondary">
                        {label}
                      </dt>
                      <dd
                        className={`mt-1 text-lg font-semibold ${critical && (label === "Spent this month" || label === "Projected month-end") ? "text-red-400" : ""}`}
                      >
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {snapshot && (
                <p className="mt-3 text-xs text-dash-ink-secondary">
                  {snapshot.error || stale ? "Saved check" : "Last checked"}:{" "}
                  {new Intl.DateTimeFormat("en-US", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: view.timezone,
                  }).format(new Date(snapshot.checkedAt))}
                </p>
              )}
              {snapshot?.error && snapshot.error !== error && (
                <p role="alert" className="mt-3 text-sm text-red-400">
                  {snapshot.error}
                </p>
              )}
              {snapshot?.emailError && (
                <p role="alert" className="mt-3 text-sm text-red-400">
                  {snapshot.emailError}
                </p>
              )}
            </div>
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
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
