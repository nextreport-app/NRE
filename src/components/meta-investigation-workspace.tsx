"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Compass,
  FlaskConical,
  History,
  LoaderCircle,
  Search,
  ShieldCheck,
} from "./investigation-icons";
import {
  investigate,
  availableOutcomes,
  nextChecks,
  outcomeLabels,
  type Outcome,
} from "@/lib/investigations/analysis";
import {
  localDay,
  periodDays,
  reviewPeriod,
  assessReview,
  type JournalEntry,
} from "@/lib/investigations/model";
import type { PerformanceFacts } from "@/lib/performance-monitor/facts";
import { campaignKey } from "@/lib/performance-monitor/explorer";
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
  const outcomes = availableOutcomes(facts),
    [outcome, setOutcome] = useState<Outcome>(outcomes[0] ?? "metaLeads"),
    [tab, setTab] = useState<"investigate" | "journal">("investigate");
  const chosen = outcomes.includes(outcome)
    ? outcome
    : (outcomes[0] ?? "metaLeads");
  const [highlight, setHighlight] = useState<string[]>([]),
    tableRef = useRef<HTMLDivElement>(null);
  const evidence = facts.campaigns.length ? investigate(facts, chosen) : null;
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
  const identity = `${checkedAt}:${chosen}:${facts.campaigns.map(campaignKey).sort().join(",")}`;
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
              : "Could not load the decision journal.",
          );
      } finally {
        if (request === historyRequest.current && !signal?.aborted)
          setHistoryBusy(false);
      }
    },
    [endpoint, sourceKey],
  );
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void loadHistory(null, controller.signal);
    });
    return () => controller.abort();
  }, [loadHistory]);
  const today = localDay(timezone),
    plannedReview = reviewPeriod(today, periodDays(facts.periodA));
  const canSave =
    fresh &&
    facts.campaigns.length <= 500 &&
    !!checkedAt &&
    evidence?.complete &&
    evidence.current !== null &&
    evidence.current > 0;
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
          outcome: chosen,
          campaignIds: facts.campaigns.map(campaignKey),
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
        "Decision saved with its evidence. Your review window starts tomorrow.",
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
        `${outcomeLabels[chosen]} · ${searchDateRange(evidence.period)} vs ${searchDateRange(evidence.previousPeriod)}\n${number(evidence.current)} vs ${number(evidence.previous)}; change ${signed(evidence.delta)}.\n${evidence.rows.map((r) => `${r.name}: ${number(r.current)} vs ${number(r.previous)} (${signed(r.delta)})`).join("\n")}\n${evidence.findings.map((finding) => `${finding.title}: ${finding.detail}`).join("\n")}\n${evidence.limitations.join("\n")}`,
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
          <span className="nre-investigation-proof">
            <ShieldCheck size={14} /> Evidence first
          </span>
        </div>
        <h3>
          Understand the change.
          <br />
          <span>Decide what happens next.</span>
        </h3>
        <p>
          Trace performance back to campaigns, inspect the evidence, and keep a
          record of what you learn.
        </p>
        <div className="nre-investigation-steps">
          <span>
            <Search size={16} /> Investigate
          </span>
          <ArrowRight size={14} />
          <span>
            <FlaskConical size={16} /> Record a change
          </span>
          <ArrowRight size={14} />
          <span>
            <History size={16} /> Review & learn
          </span>
        </div>
        <button
          type="button"
          className={`${action} nre-investigation-open`}
          aria-expanded={workspaceOpen}
          aria-controls={`investigation-body-${clientId}`}
          onClick={() => setWorkspaceOpen((value) => !value)}
        >
          {workspaceOpen ? "Collapse workspace" : "Investigate this comparison"}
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
            <Search size={16} /> Investigate
          </button>
          <button
            id={`journal-${clientId}`}
            role="tab"
            tabIndex={tab === "journal" ? 0 : -1}
            aria-selected={tab === "journal"}
            aria-controls={`journal-panel-${clientId}`}
            onClick={() => setTab("journal")}
          >
            <History size={16} /> Decision journal{" "}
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
              Reload journal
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
                These are saved figures. Update the dashboard before recording a
                decision.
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
                <div className="my-5 flex flex-wrap items-end justify-between gap-3">
                  <label className="nre-investigation-field">
                    Investigate an outcome
                    <select
                      value={chosen}
                      disabled={busy || formOpen}
                      onChange={(e) => {
                        setOutcome(e.target.value as Outcome);
                        setHighlight([]);
                      }}
                    >
                      {outcomes.map((key) => (
                        <option key={key} value={key}>
                          {outcomeLabels[key]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-sm text-dash-ink-secondary">
                    {facts.campaigns.length} campaigns in the applied scope
                    <br />
                    {searchDateRange(facts.periodA)} vs{" "}
                    {searchDateRange(facts.periodB)}
                  </p>
                </div>
                <div className="nre-investigation-scorecards">
                  <div>
                    <span>Selected period</span>
                    <strong>{number(evidence.current)}</strong>
                    <small>{outcomeLabels[chosen]}</small>
                  </div>
                  <div>
                    <span>Previous period</span>
                    <strong>{number(evidence.previous)}</strong>
                    <small>Same-length window</small>
                  </div>
                  <div>
                    <span>Observed change</span>
                    <strong>{signed(evidence.delta)}</strong>
                    <small>
                      {evidence.complete
                        ? "Campaign counts reconciled"
                        : "Totals withheld · missing evidence"}
                    </small>
                  </div>
                  <div>
                    <span>Cost per outcome</span>
                    <strong>{money(evidence.cost)}</strong>
                    <small>
                      Previously {money(evidence.previousCost)} · entire
                      selected scope
                    </small>
                  </div>
                </div>
                {!!evidence.findings.length && (
                  <div
                    className="nre-investigation-findings"
                    aria-label="Observed findings"
                  >
                    {evidence.findings.map((finding) => (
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
                        <span className="nre-investigation-tag">OBSERVED</span>
                        <h4>{finding.title}</h4>
                        <p>{finding.detail}</p>
                        <span className="nre-investigation-finding-link">
                          Inspect supporting campaigns <ArrowRight size={14} />
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="nre-investigation-subhead">
                  <div>
                    <span className="nre-investigation-tag">OBSERVED</span>
                    <h4>Where did the change come from?</h4>
                    <p>
                      Campaign contributions, including increases and decreases
                      that can cancel each other out.
                    </p>
                  </div>
                  <button
                    className={action}
                    onClick={() => void copyEvidence()}
                  >
                    Copy evidence
                  </button>
                </div>
                {highlight.length > 0 && (
                  <p role="status" className="mb-3 text-sm">
                    Supporting campaigns highlighted. Totals and saved decisions
                    still cover the entire applied scope.{" "}
                    <button
                      className="underline"
                      onClick={() => setHighlight([])}
                    >
                      Clear highlight
                    </button>
                  </p>
                )}
                <div ref={tableRef} className="nre-investigation-table">
                  <table>
                    <caption className="sr-only">
                      Campaign evidence for {outcomeLabels[chosen]}
                    </caption>
                    <thead>
                      <tr>
                        <th>Campaign</th>
                        <th>Previous</th>
                        <th>Selected</th>
                        <th>Change</th>
                        <th>Contribution</th>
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
                            <strong>{signed(row.delta)}</strong>
                          </td>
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
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <details className="nre-investigation-detail">
                  <summary>How the numbers reconcile</summary>
                  <p>
                    Net change = all increases ({number(evidence.increases)}) −
                    all decreases ({number(evidence.decreases)}). Shares use
                    increases or decreases separately, so an offsetting campaign
                    is not hidden.
                  </p>
                  {evidence.decomposition && (
                    <>
                      <div className="nre-investigation-factor-grid">
                        {[
                          [
                            "Spending & allocation",
                            evidence.decomposition.spending,
                          ],
                          [
                            "Results per unit of spend",
                            evidence.decomposition.efficiency,
                          ],
                          [
                            "New / zero-spend periods",
                            evidence.decomposition.entryExit,
                          ],
                        ].map(([label, value]) => (
                          <div key={label}>
                            <span>{label}</span>
                            <strong>{signed(value as number)}</strong>
                            <small>
                              {outcomeLabels[chosen].toLowerCase()} contributed
                            </small>
                          </div>
                        ))}
                      </div>
                      <p>
                        For campaigns spending in both periods, we split the
                        result movement symmetrically between spend and
                        results-per-spend changes, then add
                        new/zero-spend-period movements. The three terms sum to
                        the outcome change before rounding. Spending includes
                        budget allocation between campaigns; it is not an
                        isolated budget experiment. Efficiency can reflect many
                        unmeasured factors.
                      </p>
                    </>
                  )}
                </details>
                <details className="nre-investigation-detail">
                  <summary>Inspect traffic diagnostics</summary>
                  <p>
                    These traffic measures describe the same campaign scope.
                    They do not establish that link clicks caused the selected
                    outcome, especially for on-platform forms.
                  </p>
                  <div className="nre-investigation-factor-grid">
                    {(
                      [
                        ["CPM", "cpm"],
                        ["Link CTR", "linkCtr"],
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
                      TO VERIFY
                    </span>
                    <h4>Turn the evidence into a useful next step</h4>
                  </div>
                </div>
                <ol className="nre-investigation-checks">
                  {nextChecks(evidence).map((check, index) => (
                    <li key={check.title}>
                      <span>{index + 1}</span>
                      <div>
                        <h5>{check.title}</h5>
                        <p>{check.reason}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <details
                  className="nre-investigation-detail"
                  open={!evidence.complete || evidence.lowVolume}
                >
                  <summary>
                    Evidence limits · {evidence.covered}/{evidence.rows.length}{" "}
                    campaigns have both counts
                    {evidence.lowVolume ? " · low volume" : ""}
                  </summary>
                  <ul>
                    {evidence.limitations.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  <p>
                    Snapshot:{" "}
                    {checkedAt
                      ? new Intl.DateTimeFormat("en", {
                          timeZone: timezone,
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(checkedAt))
                      : "Unavailable"}{" "}
                    · {timezone}. Attribution or tracking-setting changes
                    require a separate check in Meta.
                  </p>
                </details>
                {!formOpen ? (
                  <div className="nre-investigation-next">
                    <div>
                      <h4>Make this investigation useful next week.</h4>
                      <p>
                        After making one change, save your reasoning and a
                        measurable target.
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
                      Record a decision <ArrowRight size={16} />
                    </button>
                    {!canSave && (
                      <p className="w-full text-sm">
                        A fresh, complete comparison of at most 500 campaigns
                        with a non-zero outcome baseline is required to save.
                      </p>
                    )}
                  </div>
                ) : (
                  <form
                    className="nre-investigation-form"
                    onSubmit={saveDecision}
                  >
                    <h4>Record a change you made today</h4>
                    <p>
                      Make the change in Meta or your website first. NextReport
                      does not change campaigns. Keep personal lead information
                      out of these notes.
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
                      Why might it help?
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
                        placeholder="State the hypothesis and which evidence led you to it."
                      />
                    </label>
                    <div className="flex flex-wrap gap-4">
                      <label className="nre-investigation-field">
                        Success measure
                        <select
                          value={success}
                          disabled={busy}
                          onChange={(e) => {
                            setSuccess(e.target.value as typeof success);
                            requestId.current = null;
                          }}
                        >
                          <option value="more-outcomes">
                            More {outcomeLabels[chosen].toLowerCase()}
                          </option>
                          <option value="lower-cost">
                            Lower cost per outcome
                          </option>
                        </select>
                      </label>
                      <label className="nre-investigation-field">
                        Relative target (%)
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
                    <p>
                      Baseline: {searchDateRange(facts.periodA)}. Review:{" "}
                      {searchDateRange(plannedReview)} ({timezone}), excluding
                      today’s partial day. The same campaigns and outcome will
                      be used. This is a before/after observation, not a
                      controlled experiment.
                    </p>
                    {draftKey !== identity && (
                      <p role="alert">
                        The comparison changed. Close this form and review the
                        new evidence before recording a decision.
                      </p>
                    )}
                    <div className="flex flex-wrap gap-3">
                      <button
                        className={`${action} is-primary`}
                        disabled={busy || !canSave || draftKey !== identity}
                      >
                        {busy ? (
                          <LoaderCircle size={16} className="animate-spin" />
                        ) : (
                          <Check size={16} />
                        )}
                        Save decision & baseline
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
                <h4>Your decisions, with receipts.</h4>
                <p>
                  Evidence stays attached to the decision. Reviews compare
                  complete windows and preserve what you learned.
                </p>
              </div>
              <button
                className={action}
                disabled={busy || historyBusy}
                onClick={() => void loadHistory()}
              >
                {historyBusy ? (
                  <LoaderCircle size={16} className="animate-spin" />
                ) : (
                  <History size={16} />
                )}
                Refresh journal
              </button>
            </div>
            {!entries.length && !historyBusy && !error && (
              <div className="nre-investigation-empty">
                <FlaskConical size={30} />
                <h4>Your first learning starts with one decision.</h4>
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
                        ? "REVIEWED"
                        : due
                          ? "READY TO REVIEW"
                          : "OBSERVING"}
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
                        ? "more outcomes"
                        : "lower cost"}
                    </span>
                    <span>
                      {outcomeLabels[b.evidence.outcome]} ·{" "}
                      {b.campaignIds.length} campaigns
                    </span>
                    <span>Review {searchDateRange(p)}</span>
                  </div>
                  <details className="nre-investigation-detail">
                    <summary>View saved baseline evidence</summary>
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
                          ? "outcome count"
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
                            <h5>Review the outcome before saving</h5>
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
                            What happened, and what will you do next?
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
                            Save final review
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
