"use client";
import { useEffect, useState } from "react";
import {
  ExperimentWorkspace,
  type ExperimentSeed,
} from "./experiment-workspace";
import type { ExperimentScope } from "@/lib/experiments/model";
import type { PerformanceDecision } from "@/lib/performance-decisions/model";
export function PerformanceDecisionPanel(props: {
  decisions: PerformanceDecision[];
  contextKey: string;
  fresh: boolean;
  current: string;
  previous: string;
  source: string;
  guide?: boolean;
  checkedAt?: string;
  maxAgeMs?: number;
  experimentScope?: ExperimentScope;
  experimentCurrency?: string;
}) {
  return <DecisionPanel key={props.contextKey} {...props} />;
}
function DecisionPanel({
  decisions,
  contextKey,
  fresh,
  current,
  previous,
  source,
  guide,
  checkedAt,
  maxAgeMs = 26 * 3600000,
  experimentScope,
  experimentCurrency,
}: {
  decisions: PerformanceDecision[];
  contextKey: string;
  fresh: boolean;
  current: string;
  previous: string;
  source: string;
  guide?: boolean;
  checkedAt?: string;
  maxAgeMs?: number;
  experimentScope?: ExperimentScope;
  experimentCurrency?: string;
}) {
  const [seed, setSeed] = useState<ExperimentSeed | null>(null);
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const tick = () => setClock(Date.now());
    const start = setTimeout(tick, 0),
      timer = setInterval(tick, 60000);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
    };
  }, []);
  const usable =
    fresh &&
    (!checkedAt ||
      (clock >= Date.parse(checkedAt) &&
        clock - Date.parse(checkedAt) < maxAgeMs));
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState("all"),
    [saved, setSaved] = useState<string[]>([]),
    [notice, setNotice] = useState(""),
    [ready, setReady] = useState(false);
  const storageKey = `nextreport:test-list:v1:${contextKey}`;
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const value = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
        if (Array.isArray(value))
          setSaved(
            value
              .filter((v): v is string => typeof v === "string")
              .slice(0, 200),
          );
      } catch {}
      setReady(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [storageKey]);
  function toggle(id: string) {
    const next = saved.includes(id)
      ? saved.filter((v) => v !== id)
      : [...saved, id];
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
      setNotice("Test list saved in this browser for these dates.");
    } catch {
      setNotice(
        "This browser could not save the test list. Your dashboard data is unchanged.",
      );
    }
  }
  async function copy(d: PerformanceDecision) {
    const text = [
      `${source} · ${d.scope} · ${d.goal}`,
      `Current: ${current}; Previous: ${previous}`,
      d.title,
      d.observation,
      ...d.evidence.map(
        (e) => `${e.label}: ${e.current} (previous ${e.previous})`,
      ),
      `Possible explanation: ${d.explanation}`,
      `Check first: ${d.checks.join(" ")}`,
      `Test: ${d.experiment}`,
      `Evaluate: ${d.measure}`,
      d.caution,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Evidence and test brief copied.");
    } catch {
      setNotice(
        "Copy is unavailable in this browser. The full brief is visible in the card.",
      );
    }
  }
  const filtered = decisions.filter((d) =>
    filter === "all" || filter === "saved"
      ? filter === "all" || saved.includes(d.id)
      : d.kind === filter,
  );
  const firstByGoal = [
    ...new Map(
      filtered.map((d) => [
        d.goal,
        filtered.find((first) => first.goal === d.goal)!,
      ]),
    ).values(),
  ];
  const initial = [
    ...firstByGoal,
    ...filtered.filter((d) => !firstByGoal.includes(d)),
  ].slice(0, Math.max(3, firstByGoal.length));
  const shown = expanded || filter === "saved" ? filtered : initial;
  const savedCount = decisions.filter((d) => saved.includes(d.id)).length;
  const counts = {
    attention: decisions.filter((d) => d.kind === "attention").length,
    opportunity: decisions.filter((d) => d.kind === "opportunity").length,
  };
  return (
    <section
      aria-label={`${source} performance decisions`}
      className="nre-decision-panel mt-5 rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-dash-accent">
            From performance to a next step
          </p>
          <h2 className="mt-1 text-xl font-bold text-dash-ink">
            What to investigate next
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-dash-ink-secondary">
            Evidence first, possible explanations second, one focused test next.
            These recommendations use the available metrics; they are not
            automated changes or proof of causation.
          </p>
        </div>
        {guide && (
          <a
            href="#meta-funnel-playbook"
            className="text-sm font-semibold text-dash-accent"
          >
            Open funnel playbook →
          </a>
        )}
      </div>
      <p className="mt-3 text-xs text-dash-ink-secondary">
        {source} · {current} compared with {previous}
      </p>
      {!usable ? (
        <p
          role="status"
          className="mt-4 rounded-xl border border-dash-border bg-dash-bg p-4 text-sm"
        >
          This report is saved or the last refresh failed. Refresh the dashboard
          before using recommendations; no current action is inferred from stale
          data.
        </p>
      ) : !decisions.length ? (
        <div className="mt-4 rounded-xl border border-dash-border bg-dash-bg p-4">
          <p className="font-semibold">
            A dependable recommendation needs more evidence
          </p>
          <p className="mt-2 text-sm text-dash-ink-secondary">
            The available sample, metrics or comparison does not meet the checks
            for these patterns. This does not mean performance is good or bad.
            Confirm tracking, use comparable completed dates and collect enough
            outcomes before changing strategy.
          </p>
        </div>
      ) : (
        <>
          <div
            className="mt-4 flex flex-wrap gap-2"
            role="group"
            aria-label="Decision filters"
          >
            {[
              ["all", "All decisions"],
              ["attention", `Investigate (${counts.attention})`],
              ["opportunity", `Test opportunities (${counts.opportunity})`],
              ["measurement", "Baseline & measurement"],
              ["saved", `My test list (${savedCount})`],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`nre-decision-filter min-h-10 rounded-lg border border-dash-border px-3 py-2 text-xs font-semibold ${filter === value ? "bg-blue-600 text-white" : "text-dash-ink"}`}
                aria-pressed={filter === value}
                onClick={() => {
                  setFilter(value);
                  setExpanded(false);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-4 grid min-w-0 gap-3 lg:grid-cols-2">
            {shown.map((d) => (
              <article
                key={d.id}
                className="min-w-0 rounded-xl border border-dash-border bg-dash-bg p-4"
              >
                <p className="break-words text-xs font-semibold text-dash-accent">
                  {d.scope} · {d.goal}
                </p>
                <h3 className="mt-2 text-lg font-bold leading-snug">
                  {d.title}
                </h3>
                <p className="mt-2 text-base leading-relaxed">
                  {d.observation}
                </p>
                <dl className="mt-3 space-y-2 border-y border-dash-border py-3">
                  {d.evidence.map((e) => (
                    <div
                      key={e.label}
                      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm"
                    >
                      <dt>{e.label}</dt>
                      <dd className="tabular-nums">
                        <strong>{e.current}</strong>
                        <span className="ml-2 text-xs text-dash-ink-secondary">
                          previous {e.previous}
                        </span>
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-sm leading-relaxed">
                  <strong>What this could mean: </strong>
                  {d.explanation}
                </p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-semibold text-dash-accent">
                    Check the evidence &amp; plan a test
                  </summary>
                  <div className="mt-3 text-sm leading-relaxed">
                    <p className="font-semibold">Check first</p>
                    <ol className="mt-1 list-decimal space-y-1 pl-5">
                      {d.checks.map((check) => (
                        <li key={check}>{check}</li>
                      ))}
                    </ol>
                    <p className="mt-3">
                      <strong>One test: </strong>
                      {d.experiment}
                    </p>
                    <p className="mt-3">
                      <strong>How to evaluate: </strong>
                      {d.measure}
                    </p>
                    <p className="mt-3 text-xs text-dash-ink-secondary">
                      {d.caution} The sample checks are practical screening
                      rules, not a statistical significance test.
                    </p>
                  </div>
                </details>
                <div className="mt-4 flex flex-wrap gap-2">
                  {experimentScope && (
                    <button
                      type="button"
                      className="nre-experiment-primary min-h-10 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white"
                      onClick={() =>
                        setSeed({ decision: d, source, current, previous })
                      }
                    >
                      Plan an experiment
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!ready}
                    aria-pressed={saved.includes(d.id)}
                    onClick={() => toggle(d.id)}
                    className="min-h-10 rounded-lg border border-dash-border px-3 py-2 text-xs font-semibold text-dash-accent disabled:opacity-50"
                  >
                    {saved.includes(d.id)
                      ? "Remove from my test list"
                      : "Save to my test list"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copy(d)}
                    className="min-h-10 rounded-lg border border-dash-border px-3 py-2 text-xs font-semibold text-dash-accent"
                  >
                    Copy test brief
                  </button>
                </div>
              </article>
            ))}
          </div>
          {shown.length < filtered.length && (
            <button
              type="button"
              className="mt-4 min-h-10 rounded-lg border border-dash-border px-3 py-2 text-sm font-semibold text-dash-accent"
              onClick={() => setExpanded(true)}
            >
              Show remaining {filtered.length - shown.length} decisions
            </button>
          )}
          {!shown.length && (
            <p className="mt-4 text-sm">No decisions in this view.</p>
          )}
          <p className="mt-3 text-xs text-dash-ink-secondary">
            Your test list is saved only in this browser for this account and
            date range. Saving a test does not launch it or establish that it
            caused a later change.
          </p>
        </>
      )}
      {experimentScope && (
        <ExperimentWorkspace
          scope={experimentScope}
          seed={seed}
          currency={experimentCurrency}
          onCancel={() => setSeed(null)}
        />
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm text-dash-accent">
          {notice}
        </p>
      )}
    </section>
  );
}
