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
  async function save(body: object) {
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
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error ?? "Budget update failed.");
      setView(await load());
      await onUpdated();
      if (data.snapshot?.error) throw Error(data.snapshot.error);
      setNotice(
        "action" in body && body.action === "check"
          ? "Budget updated."
          : "Saved.",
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
        ? "Monthly budget unavailable · check your Meta budget settings"
        : learning
          ? view?.enabled
            ? "Learning your spending pace"
            : "Enable tracking for daily budget checks"
          : (alert?.title.replace(
              /Meta-based plan/gi,
              "Meta budget estimate",
            ) ??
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
          <div
            className={`mt-4 grid grid-cols-1 gap-3 ${facts?.projected == null ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}
          >
            {[
              ["Spent this month", spent === null ? "—" : money(spent)],
              [
                view.source === "meta"
                  ? "Estimated monthly budget"
                  : "Saved monthly target",
                plan === null ? "—" : money(plan),
              ],
              ...(facts?.projected == null
                ? []
                : [["Expected month-end spend", money(facts.projected)]]),
            ].map(([label, value]) => (
              <div
                key={label}
                className="min-w-0 rounded-xl border border-dash-border bg-dash-card p-3 sm:p-4"
              >
                <p className="text-xs text-dash-ink-secondary">{label}</p>
                <p className="mt-1 break-words text-xl font-semibold tracking-tight text-dash-ink">
                  {value}
                </p>
                {label === "Estimated monthly budget" && (
                  <p className="mt-1 text-xs text-dash-ink-secondary">
                    From Meta budget settings
                  </p>
                )}
                {label === "Expected month-end spend" && (
                  <p className="mt-1 text-xs text-dash-ink-secondary">
                    Based on recent spend
                  </p>
                )}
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
                  <span>
                    {fresh ? "Budget used" : "Budget used · saved check"}
                  </span>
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
          {view.source === "approved" && (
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
