"use client";
import { Change } from "./meta-comparison-metrics";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Compass,
  FlaskConical,
  History,
  LoaderCircle,
  Search,
} from "./investigation-icons";
import {
  investigate,
  outcomeLabels,
  type Outcome,
} from "@/lib/investigations/analysis";
import {
  outcomeScope,
  relevantOutcomes,
  costLabels,
  resultSummary,
  learningPrompts,
} from "@/lib/investigations/presentation";
import {
  localDay,
  periodDays,
  reviewPeriod,
  shiftDay,
  assessReview,
  type JournalEntry,
} from "@/lib/investigations/model";
import type { PerformanceFacts } from "@/lib/performance-monitor/facts";
import { searchDateRange } from "@/lib/search-console/presentation";

const number = (n: number | null) =>
  n === null ? "—" : n.toLocaleString("en", { maximumFractionDigits: 2 });
const signed = (n: number | null) =>
  n === null ? "—" : `${n > 0 ? "+" : ""}${number(n)}`;
const action = "nre-investigation-action";
async function jsonRequest(url: string, init?: RequestInit) {
  const response = await fetch(url, { cache: "no-store", ...init }),
    data = await response.json();
  if (!response.ok)
    throw Error(data.error ?? "Could not complete this request.");
  return data;
}
export function MetaInvestigationWorkspace({
  clientId,
  sourceKey,
  facts,
  checkedAt,
  currency,
  timezone,
  fresh,
  onRefreshComparison,
}: {
  clientId: string;
  sourceKey: string;
  facts: PerformanceFacts;
  checkedAt?: string;
  currency: string;
  timezone: string;
  fresh: boolean;
  onRefreshComparison?: () => Promise<void>;
}) {
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const outcomes = relevantOutcomes(facts),
    [outcome, setOutcome] = useState<Outcome>(outcomes[0] ?? "metaLeads"),
    [tab, setTab] = useState<"investigate" | "journal">("investigate");
  const chosen = outcomes.includes(outcome)
    ? outcome
    : (outcomes[0] ?? "metaLeads");
  const selectedScope = outcomeScope(facts, chosen);
  const breakdownRef = useRef<HTMLDetailsElement>(null);
  const [highlight, setHighlight] = useState<string[]>([]),
    tableRef = useRef<HTMLDivElement>(null);
  const evidence = selectedScope.ids.length
    ? investigate(facts, chosen, selectedScope.ids)
    : null;
  const [entries, setEntries] = useState<JournalEntry[]>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [historyBusy, setHistoryBusy] = useState(false),
    [busy, setBusy] = useState(false),
    [operation, setOperation] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [formOpen, setFormOpen] = useState(false),
    [draftKey, setDraftKey] = useState(""),
    [change, setChange] = useState(""),
    [hypothesis, setHypothesis] = useState(""),
    [success, setSuccess] = useState<"more-outcomes" | "lower-cost">(
      "more-outcomes",
    ),
    [target, setTarget] = useState("15"),
    [learning, setLearning] = useState<Record<string, string>>({});
  const [reviewDays, setReviewDays] = useState(String(periodDays(facts.periodA)));
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const endpoint = `/api/clients/${encodeURIComponent(clientId)}/investigations`,
    requestId = useRef<string | null>(null),
    historyRequest = useRef(0);
  const money = (n: number | null) =>
    n === null
      ? "—"
      : new Intl.NumberFormat("en", {
          style: "currency",
          currency,
          maximumFractionDigits: 2,
        }).format(n);
  const identity = `${checkedAt}:${chosen}:${selectedScope.ids.slice().sort().join(",")}`;
  const loadHistory = useCallback(
    async (next: string | null = null, signal?: AbortSignal) => {
      const request = ++historyRequest.current;
      setHistoryBusy(true);
      setError("");
      try {
        const data = await jsonRequest(
          `${endpoint}?${new URLSearchParams({ sourceKey, ...(next ? { cursor: next } : {}) })}`,
          { signal },
        );
        if (request !== historyRequest.current || signal?.aborted) return;
        setEntries((old) => (next ? [...old, ...data.entries] : data.entries));
        setCursor(data.nextCursor);
      } catch (e) {
        if (request === historyRequest.current && !signal?.aborted)
          setError(
            e instanceof Error
              ? e.message
              : "Could not load your saved changes.",
          );
      } finally {
        if (request === historyRequest.current && !signal?.aborted)
          setHistoryBusy(false);
      }
    },
    [endpoint, sourceKey],
  );
  useEffect(() => {
    const openReminder = () => {
      if (window.location.hash === `#journal-panel-${clientId}`) {
        setWorkspaceOpen(true);
        setTab("journal");
      }
    };
    openReminder();
    window.addEventListener("hashchange", openReminder);
    return () => window.removeEventListener("hashchange", openReminder);
  }, [clientId]);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void loadHistory(null, controller.signal);
    });
    return () => controller.abort();
  }, [loadHistory]);
  const today = localDay(timezone),
    plannedReview = reviewPeriod(today, Number(reviewDays) >= 1 && Number(reviewDays) <= 31 ? Number(reviewDays) : 1);
  const canSave =
    fresh &&
    selectedScope.ids.length <= 500 &&
    !!checkedAt &&
    evidence?.complete &&
    evidence.current !== null &&
    evidence.current > 0;
  const validTarget =
    Number.isInteger(Number(target)) &&
    Number(target) >= 1 &&
    Number(target) <= (success === "lower-cost" ? 99 : 200);
  const stepsReady = [
    change.trim().length >= 10,
    hypothesis.trim().length >= 10,
    validTarget,
  ].filter(Boolean).length;
  const goalPreview = validTarget
    ? `${target}% ${success === "more-outcomes" ? `more ${outcomeLabels[chosen].toLowerCase()} per day` : `lower ${costLabels[chosen].toLowerCase()}`}`
    : "Choose your improvement target";
  async function saveDecision(e: React.FormEvent) {
    e.preventDefault();
    if (!canSave || draftKey !== identity) return;
    setBusy(true);
    setOperation("Saving your decision…");
    setError("");
    setNotice("");
    requestId.current ??= crypto.randomUUID();
    try {
      const data = await jsonRequest(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: requestId.current,
          sourceKey,
          checkedAt,
          reviewDays: Number(reviewDays),
          reminderEnabled,
          outcome: chosen,
          campaignIds: selectedScope.ids,
          decision: {
            change,
            hypothesis,
            success,
            targetPercent: Number(target),
          },
        }),
      });
      historyRequest.current++;
      setHistoryBusy(false);
      setEntries((old) => [
        data.entry,
        ...old.filter((r) => r.id !== data.entry.id),
      ]);
      requestId.current = null;
      setFormOpen(false);
      setChange("");
      setHypothesis("");
      setNotice(
        "Change saved with its starting figures. Your follow-up period starts tomorrow. Your saved review date is shown below.",
      );
      setTab("journal");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save decision.");
    } finally {
      setBusy(false);
    }
  }
  async function loadReview(entry: JournalEntry) {
    setBusy(true);
    setOperation("Loading the review window…");
    setError("");
    setNotice("");
    try {
      const p = entry.baseline.reviewPeriod;
      await jsonRequest(
        `/api/clients/${encodeURIComponent(clientId)}/performance-monitor`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "comparison",
            days: 7,
            customStart: p.startIso,
            customEnd: p.endIso,
          }),
        },
      );
      const data = await jsonRequest(
        `/api/clients/${encodeURIComponent(clientId)}/performance-monitor`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "check" }),
        },
      );
      if (data.snapshot?.error) throw Error(data.snapshot.error);
      await onRefreshComparison?.();
      setNotice(
        "Review dates applied to the dashboard. Inspect the figures, then record your learning.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load review dates.");
    } finally {
      setBusy(false);
    }
  }
  async function saveReview(entry: JournalEntry) {
    setBusy(true);
    setOperation("Saving your final review…");
    setError("");
    setNotice("");
    try {
      const data = await jsonRequest(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: entry.id,
          version: entry.version,
          sourceKey,
          checkedAt,
          learning: learning[entry.id] ?? "",
        }),
      });
      setEntries((old) => old.map((r) => (r.id === entry.id ? data.entry : r)));
      setNotice(
        "Learning saved. This review and its evidence are now read-only.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save review.");
    } finally {
      setBusy(false);
    }
  }
  async function copyEvidence() {
    if (!evidence) return;
    try {
      await navigator.clipboard.writeText(
        `${outcomeLabels[chosen]} · ${searchDateRange(evidence.period)} vs ${searchDateRange(evidence.previousPeriod)}\n${number(evidence.current)} vs ${number(evidence.previous)}; change ${signed(evidence.delta)}.\n${evidence.rows.map((r) => `${r.name}: ${number(r.current)} vs ${number(r.previous)} (${signed(r.delta)})`).join("\n")}\n${evidence.findings
          .filter((f) => evidence.rows.length > 1 || f.id === "tradeoff")
          .map((finding) => `${finding.title}: ${finding.detail}`)
          .join("\n")}\n${evidence.limitations.join("\n")}`,
      );
      setNotice("Evidence copied, including dates and interpretation limits.");
    } catch {
      setError(
        "Clipboard access was unavailable. You can select and copy the evidence on screen.",
      );
    }
  }
  return (
    <section
      className="nre-investigations"
      aria-label="Performance investigations"
    >
      <header className="nre-investigation-hero">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="nre-investigation-eyebrow">
            <Compass size={16} /> NEXTREPORT INVESTIGATIONS
          </span>
        </div>
        <h3>What changed in your campaigns?</h3>
        <p>
          Compare results, explore the change, and keep track of what you try.
        </p>
        <div className="nre-investigation-steps">
          <span>
            <Search size={16} /> What changed
          </span>
          <ArrowRight size={14} />
          <span>
            <FlaskConical size={16} /> Save a change
          </span>
          <ArrowRight size={14} />
          <span>
            <History size={16} /> Follow up & learn
          </span>
        </div>
        <button
          type="button"
          className={`${action} nre-investigation-open`}
          aria-expanded={workspaceOpen}
          aria-controls={`investigation-body-${clientId}`}
          onClick={() => setWorkspaceOpen((value) => !value)}
        >
          {workspaceOpen ? "Close investigation" : "Explore my results"}
          <ArrowRight size={16} />
        </button>
      </header>
      <div
        className="nre-investigation-body"
        id={`investigation-body-${clientId}`}
        hidden={!workspaceOpen}
      >
        <div
          role="tablist"
          onKeyDown={(e) => {
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
              e.preventDefault();
              const next =
                e.key === "Home"
                  ? "investigate"
                  : e.key === "End"
                    ? "journal"
                    : tab === "investigate"
                      ? "journal"
                      : "investigate";
              setTab(next);
              document.getElementById(`${next}-${clientId}`)?.focus();
            }
          }}
          aria-label="Investigation workspace"
          className="nre-investigation-tabs"
        >
          <button
            id={`investigate-${clientId}`}
            role="tab"
            tabIndex={tab === "investigate" ? 0 : -1}
            aria-selected={tab === "investigate"}
            aria-controls={`investigate-panel-${clientId}`}
            onClick={() => setTab("investigate")}
          >
            <Search size={16} /> What changed
          </button>
          <button
            id={`journal-${clientId}`}
            role="tab"
            tabIndex={tab === "journal" ? 0 : -1}
            aria-selected={tab === "journal"}
            aria-controls={`journal-panel-${clientId}`}
            onClick={() => setTab("journal")}
          >
            <History size={16} /> My changes{" "}
            <span>
              {entries.length}
              {cursor ? "+" : ""}
            </span>
          </button>
        </div>
        {error && (
          <div role="alert" className="nre-investigation-error">
            {error}{" "}
            <button
              className="underline"
              disabled={historyBusy || busy}
              onClick={() => void loadHistory()}
            >
              Reload saved changes
            </button>
          </div>
        )}
        {busy && (
          <p role="status" className="nre-investigation-notice">
            <LoaderCircle size={16} className="animate-spin" />
            {operation}
          </p>
        )}
        {notice && (
          <p role="status" className="nre-investigation-notice">
            <Check size={16} />
            {notice}
          </p>
        )}
        {tab === "investigate" && (
          <div
            role="tabpanel"
            id={`investigate-panel-${clientId}`}
            aria-labelledby={`investigate-${clientId}`}
          >
            {!fresh && (
              <p className="nre-investigation-error">
                These are saved figures. Update the dashboard before saving a
                change.
              </p>
            )}
            {!evidence || !outcomes.length ? (
              <p className="py-6">
                No supported outcome counts are available in this comparison.
                Update the source to investigate leads, purchases or link
                clicks.
              </p>
            ) : (
              <>
                <div
                  className="nre-investigation-goals"
                  role="group"
                  aria-label="Choose a result to explore"
                >
                  {outcomes.map((key) => (
                    <button
                      type="button"
                      key={key}
                      aria-pressed={chosen === key}
                      disabled={busy || formOpen}
                      onClick={() => {
                        setOutcome(key);
                        setHighlight([]);
                      }}
                    >
                      {outcomeLabels[key]}
                      <span>
                        {outcomeScope(facts, key).campaigns.length}{" "}
                        {outcomeScope(facts, key).campaigns.length === 1
                          ? "campaign"
                          : "campaigns"}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="nre-investigation-scope-note">
                  <p>
                    {selectedScope.campaigns.length}{" "}
                    {selectedScope.campaigns.length === 1
                      ? "campaign"
                      : "campaigns"}{" "}
                    included · {searchDateRange(facts.periodA)} vs{" "}
                    {searchDateRange(facts.periodB)}
                  </p>
                </div>
                <div
                  className="nre-investigation-result-story"
                  aria-live="polite"
                >
                  <span className="nre-investigation-tag">WHAT CHANGED</span>
                  <h4>
                    {resultSummary(evidence)}
                  </h4>
                  <p>
                    {evidence.complete
                      ? `${costLabels[chosen]}: ${money(evidence.previousCost)} → ${money(evidence.cost)}. Based on the campaigns included above.`
                      : "Use the campaign rows below to see which counts are unavailable. Try the matching-goal selection or update the dashboard."}
                  </p>
                </div>
                {evidence.complete && (
                  <div className="nre-investigation-scorecards">
                    <div>
                      <span
                        className="nre-investigation-card-icon"
                        aria-hidden="true"
                      >
                        <Search size={17} />
                      </span>
                      <span>Selected period</span>
                      <strong>{number(evidence.current)}</strong>
                      <small>{outcomeLabels[chosen]}</small>
                    </div>
                    <div>
                      <span
                        className="nre-investigation-card-icon"
                        aria-hidden="true"
                      >
                        <History size={17} />
                      </span>
                      <span>Previous period</span>
                      <strong>{number(evidence.previous)}</strong>
                      <small>Same number of days</small>
                    </div>
                    <div>
                      <span
                        className="nre-investigation-card-icon"
                        aria-hidden="true"
                      >
                        <ArrowRight size={17} />
                      </span>
                      <span>Change</span>
                      <strong>
                        {signed(evidence.delta)}
                      </strong>
                      <div className="nre-investigation-percentage">
                        <Change metric={{key: "results", label: outcomeLabels[chosen], current: evidence.current, previous: evidence.previous}} fresh={fresh} />
                      </div>
                      <small>
                        {evidence.complete
                          ? "Compared with the previous period"
                          : "Totals withheld · missing evidence"}
                      </small>
                    </div>
                    <div>
                      <span
                        className="nre-investigation-card-icon"
                        aria-hidden="true"
                      >
                        <Compass size={17} />
                      </span>
                      <span>{costLabels[chosen]}</span>
                      <strong>{money(evidence.cost)}</strong>
                      <div className="nre-investigation-percentage">
                        <Change metric={{key: "cost_per_result", label: costLabels[chosen], current: evidence.cost, previous: evidence.previousCost}} fresh={fresh} />
                      </div>
                      <small>Previously {money(evidence.previousCost)}</small>
                    </div>
                  </div>
                )}
                {evidence.lowVolume && (
                  <p className="nre-investigation-small-sample">
                    Small sample: fewer than 20 results in one period. Treat
                    this as an early signal.
                  </p>
                )}
                {!!evidence.findings.filter(
                  (f) => evidence.rows.length > 1 || f.id === "tradeoff",
                ).length && (
                  <div
                    className="nre-investigation-findings"
                    aria-label="Observed findings"
                  >
                    {evidence.findings
                      .filter(
                        (f) => evidence.rows.length > 1 || f.id === "tradeoff",
                      )
                      .map((finding) => (
                        <button
                          type="button"
                          key={finding.id}
                          aria-pressed={
                            highlight.length > 0 &&
                            highlight.join() === finding.campaignIds.join()
                          }
                          onClick={() => {
                            setHighlight(finding.campaignIds);
                            tableRef.current?.scrollIntoView({
                              behavior: "smooth",
                              block: "center",
                            });
                          }}
                        >
                          <span className="nre-investigation-tag">
                            OBSERVED
                          </span>
                          <h4>{finding.title}</h4>
                          <p>{finding.detail}</p>
                          <span className="nre-investigation-finding-link">
                            Show the campaigns <ArrowRight size={14} />
                          </span>
                        </button>
                      ))}
                  </div>
                )}
                <div className="nre-investigation-subhead">
                  <div>
                    <span className="nre-investigation-tag">
                      IN THE NUMBERS
                    </span>
                    <h4>
                      {evidence.rows.length === 1
                        ? "Your campaign, side by side"
                        : "Which campaigns made the difference?"}
                    </h4>
                    <p>See the numbers behind this result.</p>
                  </div>
                  <button
                    className={action}
                    onClick={() => void copyEvidence()}
                  >
                    Copy findings
                  </button>
                </div>
                {highlight.length > 0 && (
                  <p role="status" className="mb-3 text-sm">
                    Highlighted below. Your totals and saved change still use
                    all campaigns included above.{" "}
                    <button
                      className="underline"
                      onClick={() => setHighlight([])}
                    >
                      Clear highlight
                    </button>
                  </p>
                )}
                <div
                  ref={tableRef}
                  className={`nre-investigation-table ${evidence.rows.length === 1 ? "is-single" : ""}`}
                >
                  <table>
                    <caption className="sr-only">
                      Campaign evidence for {outcomeLabels[chosen]}
                    </caption>
                    <thead>
                      <tr>
                        <th>Campaign</th>
                        <th>Previous</th>
                        <th>Current</th>
                        <th>Change</th>
                        {evidence.rows.length > 1 && (
                          <th>Share of the change</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {evidence.rows.map((row) => (
                        <tr
                          key={row.id}
                          className={
                            highlight.includes(row.id) ? "is-highlighted" : ""
                          }
                        >
                          <th scope="row">{row.name}</th>
                          <td>{number(row.previous)}</td>
                          <td>{number(row.current)}</td>
                          <td>
                            <strong>
                              {signed(row.delta)}
                            </strong>
                            <div className="nre-investigation-percentage">
                              <Change metric={{key: "results", label: outcomeLabels[chosen], current: row.current, previous: row.previous}} fresh={fresh} />
                            </div>
                          </td>
                          {evidence.rows.length > 1 && (
                            <td>
                              {row.delta === null ? (
                                "Missing count"
                              ) : row.delta === 0 ? (
                                "No change"
                              ) : (
                                <>
                                  <span
                                    className={`nre-investigation-bar ${row.delta < 0 ? "is-decrease" : ""}`}
                                    style={{
                                      width: `${Math.max(3, (Math.abs(row.delta) / (row.delta > 0 ? evidence.increases : evidence.decreases)) * 100)}%`,
                                    }}
                                  />
                                  <small>
                                    {number(
                                      (Math.abs(row.delta) /
                                        (row.delta > 0
                                          ? evidence.increases
                                          : evidence.decreases)) *
                                        100,
                                    )}
                                    % of all{" "}
                                    {row.delta > 0 ? "increases" : "decreases"}
                                  </small>
                                </>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <details
                  ref={breakdownRef}
                  className="nre-investigation-detail nre-investigation-context"
                  open
                >
                  <summary>Spend and cost, side by side</summary>
                  <div className="nre-investigation-factor-grid">
                    <div>
                      <span>Amount spent</span>
                      <strong>
                        {money(evidence.previousSpend)} →{" "}
                        {money(evidence.spend)}
                      </strong>
                      <small>Previous → current period</small>
                    </div>
                    <div>
                      <span>{costLabels[chosen]}</span>
                      <strong>
                        {money(evidence.previousCost)} → {money(evidence.cost)}
                      </strong>
                      <small>For the included campaigns</small>
                    </div>
                  </div>
                  <p>
                    Compare spending with results before adjusting the budget.
                    These figures show what changed; they do not prove what
                    caused it.
                  </p>
                </details>
                <details
                  className="nre-investigation-detail nre-investigation-context"
                  open
                >
                  <summary>Look at clicks and page visits</summary>
                  <p>
                    {chosen === "metaLeads"
                      ? "Clicks and page visits are extra context for these campaigns; they do not measure Meta form completion."
                      : "Supporting figures for the included campaigns. Use these to check ad response and page visits."}
                  </p>
                  <div className="nre-investigation-factor-grid">
                    {(
                      [
                        ["Cost per 1,000 impressions", "cpm"],
                        ["Link click-through rate", "linkCtr"],
                        ["Landing-page views", "landingPageViews"],
                      ] as const
                    ).map(([label, key]) => (
                      <div key={key}>
                        <span>{label}</span>
                        <strong>
                          {key === "cpm"
                            ? money(evidence.traffic.current[key])
                            : number(evidence.traffic.current[key])}
                          {key === "linkCtr" &&
                          evidence.traffic.current[key] !== null
                            ? "%"
                            : ""}
                        </strong>
                        <small>
                          Previous:{" "}
                          {key === "cpm"
                            ? money(evidence.traffic.previous[key])
                            : number(evidence.traffic.previous[key])}
                          {key === "linkCtr" &&
                          evidence.traffic.previous[key] !== null
                            ? "%"
                            : ""}
                        </small>
                      </div>
                    ))}
                  </div>
                </details>
                <div className="nre-investigation-subhead">
                  <div>
                    <span className="nre-investigation-tag is-question">
                      MAKE SENSE OF IT
                    </span>
                    <h4>
                      {learningPrompts(evidence).length === 1
                        ? "A useful question before your next move"
                        : "Two useful questions before your next move"}
                    </h4>
                    <p>Use these prompts to decide what to check next.</p>
                  </div>
                </div>
                <div className="nre-investigation-learning">
                  {learningPrompts(evidence).map((prompt, index) => (
                    <details key={`${chosen}:${prompt.id}`} open>
                      <summary>
                        <span aria-hidden="true">{index + 1}</span>
                        {prompt.title}
                      </summary>
                      <p>{prompt.answer}</p>
                      {prompt.target === "details" &&
                        evidence.decomposition && (
                          <button
                            type="button"
                            className={action}
                            onClick={() => {
                              if (breakdownRef.current) {
                                breakdownRef.current.open = true;
                                breakdownRef.current.scrollIntoView({
                                  behavior: "smooth",
                                  block: "center",
                                });
                              }
                            }}
                          >
                            Show me the spend breakdown <ArrowRight size={14} />
                          </button>
                        )}
                      {prompt.target === "campaigns" && (
                        <button
                          type="button"
                          className={action}
                          onClick={() => {
                            setHighlight(evidence.rows.map((r) => r.id));
                            tableRef.current?.scrollIntoView({
                              behavior: "smooth",
                              block: "center",
                            });
                          }}
                        >
                          Show the campaign figures <ArrowRight size={14} />
                        </button>
                      )}
                    </details>
                  ))}
                </div>
                {!formOpen ? (
                  <div className="nre-investigation-next">
                    <div>
                      <h4>See what happens after your change.</h4>
                      <p>
                        Changed a form, ad or landing page? Save what you tried
                        and compare the next period.
                      </p>
                    </div>
                    <button
                      className={`${action} is-primary`}
                      disabled={!canSave || busy}
                      onClick={() => {
                        setDraftKey(identity);
                        requestId.current = null;
                        setFormOpen(true);
                      }}
                    >
                      Save a change to follow up <ArrowRight size={16} />
                    </button>
                    {!canSave && (
                      <p className="w-full text-sm">
                        {!fresh
                          ? "Update the dashboard before saving a change."
                          : !evidence.complete
                            ? "Some counts are unavailable. Use matching campaigns or update the dashboard first."
                            : selectedScope.ids.length > 500
                              ? "Choose a smaller set of campaigns to follow up."
                              : "At least one current result is needed to set a percentage improvement goal."}
                      </p>
                    )}
                  </div>
                ) : (
                  <form
                    className="nre-investigation-form"
                    onSubmit={saveDecision}
                  >
                    <div className="nre-investigation-form-heading">
                      <span
                        className="nre-investigation-form-symbol"
                        aria-hidden="true"
                      >
                        <FlaskConical size={24} />
                      </span>
                      <div>
                        <span className="nre-investigation-tag">
                          YOUR NEXT LEARNING
                        </span>
                        <h4>Save a change you made today</h4>
                        <p>
                          Capture what you tried. We’ll keep the starting
                          figures ready for your follow-up.
                        </p>
                      </div>
                    </div>
                    <ol
                      className="nre-investigation-form-progress"
                      aria-label="Change form progress"
                    >
                      {[
                        ["Describe the change", change.trim().length >= 10],
                        [
                          "Explain your expectation",
                          hypothesis.trim().length >= 10,
                        ],
                        ["Set your goal", validTarget],
                      ].map(([label, done], i) => (
                        <li
                          key={String(label)}
                          data-complete={done ? "true" : "false"}
                        >
                          <span aria-hidden="true">
                            {done ? <Check size={15} /> : i + 1}
                          </span>
                          {label}
                        </li>
                      ))}
                    </ol>
                    <p className="nre-investigation-form-note">
                      Record a change already made in Meta or your website. Keep
                      personal lead details out of these notes.
                    </p>
                    <label className="nre-investigation-field">
                      What did you change?
                      <textarea
                        disabled={busy}
                        required
                        minLength={10}
                        maxLength={600}
                        value={change}
                        onChange={(e) => {
                          setChange(e.target.value);
                          requestId.current = null;
                        }}
                        placeholder="For example: replaced the form introduction in the selected campaign."
                      />
                    </label>
                    <label className="nre-investigation-field">
                      What do you expect to improve?
                      <textarea
                        disabled={busy}
                        required
                        minLength={10}
                        maxLength={1000}
                        value={hypothesis}
                        onChange={(e) => {
                          setHypothesis(e.target.value);
                          requestId.current = null;
                        }}
                        placeholder="For example: a shorter form may bring more qualified leads."
                      />
                    </label>
                    <div className="flex flex-wrap gap-4">
                      <label className="nre-investigation-field">
                        What would count as progress?
                        <select
                          value={success}
                          disabled={busy}
                          onChange={(e) => {
                            setSuccess(e.target.value as typeof success);
                            requestId.current = null;
                          }}
                        >
                          <option value="more-outcomes">
                            More {outcomeLabels[chosen].toLowerCase()} per day
                          </option>
                          <option value="lower-cost">
                            Lower {costLabels[chosen].toLowerCase()}
                          </option>
                        </select>
                      </label>
                      <label className="nre-investigation-field">
                        Improvement to aim for (%)
                        <input
                          disabled={busy}
                          required
                          type="number"
                          min="1"
                          max={success === "lower-cost" ? 99 : 200}
                          step="1"
                          value={target}
                          onChange={(e) => {
                            setTarget(e.target.value);
                            requestId.current = null;
                          }}
                        />
                      </label>
                    </div>
                    <div className="nre-investigation-timing">
                      <h5>When would you like to review?</h5>
                      <div className="flex flex-wrap gap-4">
                        <label className="nre-investigation-field">
                          Complete days to observe (1–31)
                          <input type="number" required min={1} max={31} step={1} value={reviewDays} disabled={busy}
                            onChange={(e) => {setReviewDays(e.target.value); requestId.current = null;}} />
                        </label>
                        <label className="nre-investigation-field">
                          Come back to review on
                          <input type="date" required min={shiftDay(today, 2)} max={shiftDay(today, 32)}
                            value={shiftDay(plannedReview.endIso, 1)} disabled={busy}
                            onChange={(e) => {if(e.target.value) setReviewDays(String(periodDays({startIso: today, endIso: e.target.value}) - 2)); requestId.current = null;}} />
                        </label>
                      </div>
                      <p>Observation starts tomorrow, excluding today’s partial day. Review opens the day after your last complete observation day, in {timezone}.</p>
                      {Number(reviewDays) < 3 && <p role="status">A short test is an early signal. We’ll show the movement but withhold a target verdict with fewer than three complete days.</p>}
                      <p>Volume targets compare outcomes per day so different window lengths remain comparable. Other changes can affect the result.</p>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={reminderEnabled} disabled={busy} onChange={(e) => {setReminderEnabled(e.target.checked); requestId.current = null;}} />
                        Remind me in NextReport when this review is ready
                      </label>
                      <small>The reminder appears in your notification bell. It invites you to load fresh results; it does not automatically judge the change.</small>
                    </div>
                    <div
                      className="nre-investigation-goal-preview"
                      aria-live="polite"
                    >
                      <span className="nre-investigation-tag">
                        YOUR FOLLOW-UP PLAN
                      </span>
                      <h5>{goalPreview}</h5>
                      <p>
                        Starting from {number(evidence.current)}{" "}
                        {outcomeLabels[chosen].toLowerCase()} at{" "}
                        {money(evidence.cost)} per result, across{" "}
                        {selectedScope.ids.length}{" "}
                        {selectedScope.ids.length === 1
                          ? "campaign"
                          : "campaigns"}
                        .
                      </p>
                      <p>
                        Follow-up: {searchDateRange(plannedReview)} · {timezone}. Review from {shiftDay(plannedReview.endIso, 1)}.
                      </p>
                      <small>
                        {stepsReady} of 3 steps ready
                        {stepsReady === 3 && canSave && draftKey === identity
                          ? " · Ready to save"
                          : ""}
                      </small>
                    </div>
                    <p>
                      Starting figures: {searchDateRange(facts.periodA)}.
                      Follow-up: {searchDateRange(plannedReview)} ({timezone}),
                      excluding today’s partial day. We will compare the same
                      campaigns and result type. Other changes may also affect
                      the result.
                    </p>
                    {draftKey !== identity && (
                      <p role="alert">
                        The comparison changed. Close this form and review the
                        new evidence before recording a decision.
                      </p>
                    )}
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="submit"
                        className={`${action} is-primary`}
                        disabled={busy || !canSave || draftKey !== identity}
                      >
                        {busy ? (
                          <LoaderCircle size={16} className="animate-spin" />
                        ) : (
                          <Check size={16} />
                        )}
                        Save change & starting figures
                      </button>
                      <button
                        className={action}
                        type="button"
                        disabled={busy}
                        onClick={() => setFormOpen(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </div>
        )}
        {tab === "journal" && (
          <div
            role="tabpanel"
            id={`journal-panel-${clientId}`}
            aria-labelledby={`journal-${clientId}`}
            className="pt-5"
          >
            <div className="nre-investigation-subhead">
              <div>
                <h4>Keep track of what you try.</h4>
                <p>
                  Each saved change keeps its starting figures, goal and
                  follow-up result.
                </p>
              </div>

            </div>
            {!entries.length && !historyBusy && !error && (
              <div className="nre-investigation-empty">
                <FlaskConical size={30} />
                <h4>Your first change starts here.</h4>
                <p>
                  Investigate a change, record what you did, and return after
                  the review window to see what happened.
                </p>
                <button
                  className={`${action} is-primary`}
                  onClick={() => setTab("investigate")}
                >
                  Explore the evidence
                </button>
              </div>
            )}
            {entries.map((entry) => {
              const b = entry.baseline,
                p = b.reviewPeriod,
                due = today > p.endIso,
                matching =
                  fresh &&
                  facts.periodA.startIso === p.startIso &&
                  facts.periodA.endIso === p.endIso;
              const compatible =
                b.currency === currency && b.timezone === timezone;
              let preview = null;
              try {
                if (matching && compatible && !entry.review)
                  preview = investigate(
                    facts,
                    b.evidence.outcome,
                    b.campaignIds,
                  );
              } catch {}
              const previewAssessment = preview
                ? assessReview(b.evidence, preview, b.decision)
                : null;

              return (
                <article
                  className="nre-investigation-journal-card"
                  key={entry.id}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="nre-investigation-tag">
                      {entry.review
                        ? "FOLLOW-UP SAVED"
                        : due
                          ? "READY TO FOLLOW UP"
                          : "WAITING FOR FOLLOW-UP"}
                    </span>
                    <small>
                      Recorded {b.actionDate} · {b.timezone}
                    </small>
                  </div>
                  <h4>{b.decision.change}</h4>
                  <p>{b.decision.hypothesis}</p>
                  <div className="nre-investigation-journal-meta">
                    <span>
                      Target: {b.decision.targetPercent}%{" "}
                      {b.decision.success === "more-outcomes"
                        ? "more outcomes per day"
                        : "lower cost"}
                    </span>
                    <span>
                      {outcomeLabels[b.evidence.outcome]} ·{" "}
                      {b.campaignIds.length}{" "}
                      {b.campaignIds.length === 1 ? "campaign" : "campaigns"}
                    </span>
                    <span>Observe {searchDateRange(p)} · Review from {shiftDay(p.endIso, 1)}</span>
                    <span>{b.reminderEnabled === false ? "Reminder off" : "Notification bell reminder enabled"}</span>
                  </div>
                  <p className="nre-investigation-review-basis">
                    Starting window: {periodDays(b.evidence.period)} days · {number(b.evidence.current === null ? null : b.evidence.current / periodDays(b.evidence.period))} outcomes per day.
                    Follow-up: {periodDays(p)} complete days. Volume targets use outcomes per day; cost targets use cost per outcome.
                  </p>
                  <details className="nre-investigation-detail">
                    <summary>View starting figures</summary>
                    <p>
                      {searchDateRange(b.evidence.period)} ·{" "}
                      {number(b.evidence.current)} outcomes · Spend{" "}
                      {new Intl.NumberFormat("en", {
                        style: "currency",
                        currency: b.currency,
                      }).format(b.evidence.spend)}
                      . Snapshot {b.checkedAt}.
                    </p>
                    <ul>
                      {b.evidence.rows.map((row) => (
                        <li key={row.id}>
                          {row.name}: {number(row.current)} vs{" "}
                          {number(row.previous)} ({signed(row.delta)})
                        </li>
                      ))}
                    </ul>
                  </details>
                  {entry.review ? (
                    <div className="nre-investigation-review">
                      <h5>
                        {entry.review.assessment.state === "target-met"
                          ? "Observed target met"
                          : entry.review.assessment.state === "target-not-met"
                            ? "Observed target not met"
                            : "Inconclusive"}
                      </h5>
                      <p>{entry.review.assessment.reason}</p>
                      <p>
                        Measured movement:{" "}
                        {signed(entry.review.assessment.changePercent)}
                        {entry.review.assessment.changePercent !== null
                          ? "%"
                          : ""}{" "}
                        in{" "}
                        {b.decision.success === "more-outcomes"
                          ? "outcomes per day"
                          : "cost per outcome"}
                        .
                      </p>
                      {entry.review.evidence.current !== null &&
                        b.evidence.current !== null &&
                        entry.review.evidence.current < b.evidence.current && (
                          <p>
                            Outcome volume declined. Meeting an efficiency
                            target alone does not establish a business
                            improvement.
                          </p>
                        )}

                      <p>
                        Outcomes: {number(b.evidence.current)} →{" "}
                        {number(entry.review.evidence.current)} · Spend:{" "}
                        {number(b.evidence.spend)} →{" "}
                        {number(entry.review.evidence.spend)} {b.currency} ·
                        Cost/outcome: {number(b.evidence.cost)} →{" "}
                        {number(entry.review.evidence.cost)} {b.currency}.
                      </p>
                      <h5 className="mt-3">What you learned</h5>
                      <p className="whitespace-pre-wrap">
                        {entry.review.learning}
                      </p>
                      <small>
                        Saved with snapshot {entry.review.checkedAt}. Further
                        changes require a new decision.
                      </small>
                    </div>
                  ) : (
                    <>
                      {!compatible ? (
                        <p className="nre-investigation-error">
                          Currency or timezone changed since this decision.
                          Restore the original settings to compare these
                          windows.
                        </p>
                      ) : !due ? (
                        <p className="mt-4 text-sm">
                          Let the full window finish. Review from{" "}
                          {new Date(Date.parse(p.endIso + "T12:00Z") + 86400000)
                            .toISOString()
                            .slice(0, 10)}{" "}
                          in {b.timezone}.
                        </p>
                      ) : !matching ? (
                        <div className="mt-4">
                          <p className="mb-3 text-sm">
                            Load {searchDateRange(p)} to review the same
                            campaign scope. This changes the dashboard’s applied
                            dates.
                          </p>
                          <button
                            className={action}
                            disabled={busy || !onRefreshComparison}
                            onClick={() => void loadReview(entry)}
                          >
                            Load review window <ArrowRight size={16} />
                          </button>
                        </div>
                      ) : (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void saveReview(entry);
                          }}
                          className="mt-4 space-y-3"
                        >
                          <div
                            className="nre-investigation-review"
                            aria-label="Review evidence preview"
                          >
                            <h5>Compare before and after</h5>
                            {preview && preview.complete ? (
                              <>
                                <div className="nre-investigation-factor-grid">
                                  <div>
                                    <span>Outcomes · baseline → review</span>
                                    <strong>
                                      {number(b.evidence.current)} →{" "}
                                      {number(preview.current)}
                                    </strong>
                                  </div>
                                  <div>
                                    <span>Spend · {b.currency}</span>
                                    <strong>
                                      {number(b.evidence.spend)} →{" "}
                                      {number(preview.spend)}
                                    </strong>
                                  </div>
                                  <div>
                                    <span>Cost per outcome · {b.currency}</span>
                                    <strong>
                                      {number(b.evidence.cost)} →{" "}
                                      {number(preview.cost)}
                                    </strong>
                                  </div>
                                </div>
                                <p>
                                  {previewAssessment?.state === "target-met"
                                    ? "Observed target met."
                                    : previewAssessment?.state ===
                                        "target-not-met"
                                      ? "Observed target not met."
                                      : "Inconclusive."}{" "}
                                  {previewAssessment?.reason}
                                </p>
                                {preview.current !== null &&
                                  b.evidence.current !== null &&
                                  preview.current < b.evidence.current && (
                                    <p>
                                      Outcome volume declined. An efficiency
                                      target alone does not establish a business
                                      improvement.
                                    </p>
                                  )}
                              </>
                            ) : (
                              <p>
                                Include all saved campaigns in the campaign
                                selection and resolve missing counts before
                                finalizing. The saved campaign scope is never
                                widened automatically.
                              </p>
                            )}
                          </div>
                          <label className="nre-investigation-field">
                            What did you learn, and what will you try next?
                            <textarea
                              disabled={busy}
                              required
                              minLength={10}
                              maxLength={2000}
                              value={learning[entry.id] ?? ""}
                              onChange={(e) =>
                                setLearning((old) => ({
                                  ...old,
                                  [entry.id]: e.target.value,
                                }))
                              }
                            />
                          </label>
                          <p className="text-sm">
                            Saving finalizes this review. Target assessment is
                            calculated from the source snapshot, not your notes.
                            Before/after movement does not establish causation.
                          </p>
                          <button
                            className={`${action} is-primary`}
                            disabled={busy || !preview?.complete}
                          >
                            Save follow-up
                          </button>
                        </form>
                      )}
                    </>
                  )}
                </article>
              );
            })}
            {cursor && (
              <button
                className={`${action} mt-4`}
                disabled={historyBusy || busy}
                onClick={() => void loadHistory(cursor)}
              >
                Load older decisions
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
