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
  const [notice, setNotice] = useState("");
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
  const actionable = decisions
    .filter((d) => d.kind !== "measurement")
    .sort(
      (a, b) =>
        (a.kind === "attention" ? 0 : 1) - (b.kind === "attention" ? 0 : 1) ||
        b.rank - a.rank,
    );
  const measurement = decisions.filter(
    (d) =>
      d.kind === "measurement" &&
      d.title !== "No strong change warrants a broad reset",
  );
  const firstByGoal = [
    ...new Map(
      actionable.map((d) => [
        d.goal,
        actionable.find((first) => first.goal === d.goal)!,
      ]),
    ).values(),
  ];
  const initial = [
    ...firstByGoal,
    ...actionable.filter((d) => !firstByGoal.includes(d)),
  ].slice(0, 3);
  const shown = expanded ? actionable : initial;
  function card(d: PerformanceDecision, index: number) {
    return (
      <article
        key={d.id}
        className="min-w-0 rounded-xl border border-dash-border bg-dash-bg p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 break-words text-xs font-medium text-dash-ink-secondary">
            {d.scope} · {d.goal}
          </p>
          <span
            className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${d.kind === "attention" ? "bg-amber-400/10 text-dash-ink" : "bg-blue-400/10 text-dash-ink"}`}
          >
            {d.kind === "attention"
              ? "Needs attention"
              : d.kind === "opportunity"
                ? "Opportunity"
                : "Check measurement"}
          </span>
        </div>
        <h3 className="mt-3 text-lg font-semibold leading-snug text-dash-ink">
          {d.observation}
        </h3>
        <div className="mt-3 flex items-start gap-3 rounded-lg border-l-2 border-l-blue-500 bg-dash-card p-3 text-sm leading-relaxed">
          <span className="shrink-0 font-semibold text-dash-accent">
            Next check
          </span>
          <p>{d.checks[0] ?? d.experiment}</p>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-dash-accent">
            Evidence &amp; next steps
          </summary>
          <div className="mt-3 space-y-3 text-sm leading-relaxed">
            <dl className="divide-y divide-dash-border">
              {d.evidence.map((e) => (
                <div
                  key={e.label}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2"
                >
                  <dt>{e.label}</dt>
                  <dd className="tabular-nums">
                    <strong>{e.current}</strong>
                    <span className="ml-2 text-xs text-dash-ink-secondary">
                      was {e.previous}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
            <p>{d.explanation}</p>
            {d.checks.length > 1 && (
              <div>
                <p className="font-semibold">Also check</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {d.checks.slice(1).map((check) => (
                    <li key={check}>{check}</li>
                  ))}
                </ul>
              </div>
            )}
            <p>
              <strong>Suggested test: </strong>
              {d.experiment}
            </p>
            <p>
              <strong>How to evaluate: </strong>
              {d.measure}
            </p>
            <p className="text-xs text-dash-ink-secondary">
              {d.caution} Sample checks are not a statistical significance test.
            </p>
            <div className="flex flex-wrap gap-2">
              {experimentScope && (
                <button
                  type="button"
                  className="nre-experiment-primary min-h-10 rounded-lg px-3 py-2 text-xs font-semibold"
                  onClick={() =>
                    setSeed({ decision: d, source, current, previous })
                  }
                >
                  Plan an experiment
                </button>
              )}
              <button
                type="button"
                onClick={() => void copy(d)}
                className="min-h-10 rounded-lg border border-dash-border px-3 py-2 text-xs font-semibold text-dash-accent"
              >
                Copy test brief
              </button>
            </div>
            {guide && index === 0 && (
              <a
                href="#meta-funnel-playbook"
                className="inline-block text-sm font-semibold text-dash-accent"
              >
                Funnel planning guide →
              </a>
            )}
          </div>
        </details>
      </article>
    );
  }
  return (
    <section
      aria-label={`${source} performance decisions`}
      className="nre-decision-panel mt-5 rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5"
    >
      <h2 className="text-xl font-bold text-dash-ink">Performance insights</h2>
      <p className="mt-1 text-sm text-dash-ink-secondary">
        What changed and what to check next.
      </p>
      <p className="mt-2 text-xs text-dash-ink-secondary">
        {current} vs {previous}
      </p>
      {!usable ? (
        <p
          role="status"
          className="mt-4 rounded-xl border border-dash-border bg-dash-bg p-4 text-sm"
        >
          Refresh the dashboard to see current insights. These figures are saved
          or the last refresh failed.
        </p>
      ) : (
        <>
          {shown.length ? (
            <div className="mt-4 space-y-3">{shown.map(card)}</div>
          ) : (
            <p className="mt-4 rounded-xl border border-dash-border bg-dash-bg p-4 text-sm">
              No clear action is supported by this comparison. This does not
              mean performance is good or bad.
            </p>
          )}
          {shown.length < actionable.length && (
            <button
              type="button"
              className="mt-3 min-h-10 rounded-lg border border-dash-border px-3 py-2 text-sm font-semibold text-dash-accent"
              onClick={() => setExpanded(true)}
            >
              Show {actionable.length - shown.length} more insights
            </button>
          )}
          {!!measurement.length && (
            <details className="mt-4 border-t border-dash-border pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-dash-ink-secondary">
                Measurement checks ({measurement.length})
              </summary>
              <div className="mt-3 space-y-3">{measurement.map(card)}</div>
            </details>
          )}
        </>
      )}
      {experimentScope && (
        <ExperimentWorkspace
          scope={experimentScope}
          seed={usable ? seed : null}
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
