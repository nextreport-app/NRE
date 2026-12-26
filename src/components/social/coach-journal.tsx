"use client";
import { SaveReportEvidence } from "../save-report-evidence";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CONTENT_GOALS,
  type ContentFinding,
  type ContentGoal,
} from "@/lib/social/content-brief";
import {
  coachReviewWindow,
  coachValue,
  type CoachExperiment,
  type CoachPublication,
  type CoachPlan,
} from "@/lib/social/coach-journal";
import type { ContentPlan } from "@/lib/social/content-plan";
import type { SocialContent, SocialPlatform } from "@/lib/social/model";
import { socialButton, socialInput, socialPrimary } from "./shared";
const event = "nextreport:coach-journal";
const date = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const number = (value: number | null) =>
  value === null
    ? "Unavailable"
    : new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(value);
function endpoint(propertyId: string) {
  return `/api/social/properties/${encodeURIComponent(propertyId)}/coach-experiments`;
}
async function write(propertyId: string, method: string, body: unknown) {
  const response = await fetchWithTimeout(endpoint(propertyId), {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(
      data.error ??
        "Could not save. Your input is still here; retry or reload the journal.",
    );
  return data.experiment as CoachExperiment;
}
export function SaveCoachExperiment({
  propertyId,
  finding,
  goal,
  business,
  onBusinessChange,
  draft,
  contentIds,
}: {
  contentIds: string[];
  propertyId: string;
  finding: ContentFinding;
  goal: ContentGoal;
  business: string;
  onBusinessChange: (value: string) => void;
  draft: ContentPlan | null;
}) {
  const [open, setOpen] = useState(false),
    [change, setChange] = useState(""),
    [promotion, setPromotion] = useState("unknown"),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState("");
  const pending = useRef<{ key: string; id: string } | null>(null);
  async function save() {
    setBusy(true);
    setError("");
    try {
      const body = {
        platform: finding.post.platform,
        goal,
        business,
        change,
        promotion,
        draft,
        referenceId: finding.post.id,
        contentIds,
      };
      const key = JSON.stringify(body);
      if (pending.current?.key !== key)
        pending.current = { key, id: crypto.randomUUID() };
      await write(propertyId, "POST", { ...body, id: pending.current.id });
      setNotice(
        "Experiment saved to your account. It will be here after refresh and on your other devices.",
      );
      setOpen(false);
      window.dispatchEvent(new Event(event));
    } catch (e) {
      setError(requestErrorMessage(e, "Could not save."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 rounded-xl border border-dash-border p-4">
      <button
        type="button"
        className={socialPrimary}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        Save this experiment
      </button>
      {open && (
        <div className="mt-4 space-y-3">
          <label className="block text-sm font-medium">
            Business and audience
            <textarea
              className={socialInput}
              value={business}
              onChange={(e) => onBusinessChange(e.target.value)}
              disabled={busy}
              minLength={10}
              maxLength={1000}
            />
          </label>
          <label className="block text-sm font-medium">
            The one thing I will change
            <textarea
              className={socialInput}
              value={change}
              onChange={(e) => setChange(e.target.value)}
              disabled={busy}
              minLength={8}
              maxLength={1000}
              placeholder="For example: show the finished result before explaining the workflow."
            />
          </label>
          <label className="block text-sm font-medium">
            Promotion used on the baseline posts
            <select
              className={socialInput}
              value={promotion}
              onChange={(e) => setPromotion(e.target.value)}
              disabled={busy}
            >
              <option value="unknown">Unknown / mixed</option>
              <option value="unpromoted">
                No paid promotion on these posts
              </option>
              <option value="promoted">
                Paid promotion with a similar setup
              </option>
            </select>
          </label>
          <p className="text-xs text-dash-ink-secondary">
            Keeps the same post format; test an opening, message or call to action. Saves your goal, business context, available AI draft and a frozen
            copy of the reference and comparison observations. Unknown or
            changed promotion context will make the outcome inconclusive.
            Nothing is published or scheduled automatically.
          </p>
          <button
            type="button"
            className={socialPrimary}
            disabled={
              busy || business.trim().length < 10 || change.trim().length < 8
            }
            onClick={() => void save()}
          >
            {busy ? "Saving experiment…" : "Confirm and save experiment"}
          </button>
        </div>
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
    </div>
  );
}
export function CoachJournal({
  propertyId,
  platform,
  items,
  onUseContext,
  now,
}: {
  now: number;
  propertyId: string;
  platform: SocialPlatform;
  items: SocialContent[];
  onUseContext: (business: string, goal: ContentGoal) => void;
}) {
  const [rows, setRows] = useState<CoachExperiment[]>([]),
    [next, setNext] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const sequence = useRef({ value: 0 });
  useEffect(() => {
    const refresh = () => setRevision((v) => v + 1);
    window.addEventListener(event, refresh);
    return () => window.removeEventListener(event, refresh);
  }, []);
  const load = useCallback(
    async (cursor?: string) => {
      const n = ++sequence.current.value;
      setBusy(true);
      setError("");
      try {
        const response = await fetchWithTimeout(
          `${endpoint(propertyId)}?platform=${platform}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
          { cache: "no-store" },
        );
        const data = await response.json();
        if (!response.ok) throw Error(data.error ?? "Journal could not load.");
        if (sequence.current.value === n) {
          setRows((old) =>
            cursor
              ? [
                  ...new Map(
                    [...old, ...data.experiments].map((row) => [row.id, row]),
                  ).values(),
                ]
              : data.experiments,
          );
          setNext(data.next);
        }
      } catch (e) {
        if (sequence.current.value === n)
          setError(requestErrorMessage(e, "Journal could not load."));
      } finally {
        if (sequence.current.value === n) setBusy(false);
      }
    },
    [propertyId, platform],
  );
  useEffect(() => {
    const current = sequence.current;
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      current.value++;
    };
  }, [load, revision]);
  const inReviewWindow = rows.filter((row) => row.status === "running" && row.publication &&
    coachReviewWindow(row.plan, row.publication, now).state === "open").length;
  const priority = (row: CoachExperiment) => row.status === "running" && row.publication
    ? ({ open: 0, passed: 1, scheduled: 2 })[coachReviewWindow(row.plan, row.publication, now).state]
    : row.status === "planned" ? 3 : 4;
  const orderedRows = [...rows].sort((a, b) => priority(a) - priority(b) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return (
    <section
      className="mt-6 rounded-2xl border border-dash-border p-4 sm:p-5"
      aria-label="Saved Content Coach experiments"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold">Your experiment journal</h3>
          <p className="mt-1 text-sm text-dash-ink-secondary">
            Plan → publish → review. Saved privately to this account, beyond the
            current date filter. Review times use your local time zone.
          </p>
        </div>
        <button
          type="button"
          className={socialButton}
          disabled={busy}
          onClick={() => setRevision((v) => v + 1)}
        >
          Reload journal
        </button>
      </div>
      {!!inReviewWindow && <p role="status" className="mt-3 text-sm font-semibold text-dash-accent">
        {inReviewWindow} {inReviewWindow === 1 ? "published test is" : "published tests are"} in the review capture window. Check the saved measurement status below. Reload the journal to see updates.
        {next ? " These counts cover loaded experiments; load older entries to see more." : ""}
      </p>}
      {busy && (
        <p role="status" className="mt-3 text-sm">
          Loading saved experiments…
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-dash-error">
          {error}
        </p>
      )}
      {!busy && !error && !rows.length && (
        <p className="mt-4 text-sm">
          No saved experiments for this Page and platform yet. Save a plan from
          the evidence brief above.
        </p>
      )}
      <div className="mt-4 space-y-4">
        {orderedRows.map((row) => (
          <JournalCard
            key={`${row.id}:${row.version}`}
            row={row}
            items={items}
            propertyId={propertyId}
            platform={platform}
            now={now}
            onSaved={() => setRevision((v) => v + 1)}
            onUseContext={onUseContext}
          />
        ))}
      </div>
      {next && (
        <button
          type="button"
          className={`${socialButton} mt-4`}
          disabled={busy}
          onClick={() => void load(next)}
        >
          Load older experiments
        </button>
      )}
    </section>
  );
}
function JournalCard({
  row,
  items,
  propertyId,
  platform,
  now,
  onSaved,
  onUseContext,
}: {
  now: number;
  row: CoachExperiment;
  items: SocialContent[];
  propertyId: string;
  platform: SocialPlatform;
  onSaved: () => void;
  onUseContext: (business: string, goal: ContentGoal) => void;
}) {
  const [autoCapture, setAutoCapture] = useState(row.automation?.captureEnabled ?? true),
    [emailReminders, setEmailReminders] = useState(row.automation?.emailEnabled ?? false);
  const [postId, setPostId] = useState(""),
    [promotion, setPromotion] = useState("unknown"),
    [notes, setNotes] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const candidates = items.filter(
    (item) =>
      item.platform === platform &&
      item.format === row.plan.reference.format &&
      Date.parse(item.publishedAt) >= Date.parse(row.createdAt) &&
      ![row.plan.reference, ...row.plan.peers].some((p) => p.id === item.id),
  );
  const reviewWindow = row.publication
    ? coachReviewWindow(row.plan, row.publication, now)
    : null;
  async function action(value: unknown) {
    setBusy(true);
    setError("");
    try {
      await write(propertyId, "PATCH", {
        id: row.id,
        version: row.version,
        platform,
        ...(value as object),
      });
      onSaved();
      return true;
    } catch (e) {
      setError(requestErrorMessage(e, "Could not save."));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function copyPlan() {
    try {
      await navigator.clipboard.writeText(
        [
          row.plan.business,
          `Goal: ${CONTENT_GOALS[row.plan.goal].label}`,
          `One change: ${row.plan.change}`,
          row.plan.draft ? JSON.stringify(row.plan.draft, null, 2) : "",
          row.notes ?? "",
        ]
          .filter(Boolean)
          .join("\n\n"),
      );
      setNotice("Saved plan copied.");
    } catch {
      setNotice("Copy unavailable. Your saved plan is shown below.");
    }
  }
  return (
    <article className="min-w-0 rounded-xl border border-dash-border bg-dash-bg p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="break-words font-semibold">{row.plan.change}</h4>
        <span className="rounded-full bg-blue-500/10 px-3 py-1 text-xs font-semibold">
          {
            {
              planned: "Planned",
              running: "Published",
              completed: "Reviewed",
              stopped: "Stopped",
            }[row.status]
          }
        </span>
      </div>
      <p className="mt-2 text-sm">
        {CONTENT_GOALS[row.plan.goal].label} · Saved {date(row.createdAt)}
      </p>
      <details className="mt-3 text-sm">
        <summary className="min-h-11 cursor-pointer font-semibold">
          Saved business, draft and baseline
        </summary>
        <p className="mt-2 break-words">{row.plan.business}</p>
        <p className="mt-2">
          Baseline frozen from {row.plan.peers.length} comparison posts ·{" "}
          {Math.round(
            (Date.parse(row.plan.reference.observedAt) -
              Date.parse(row.plan.reference.publishedAt)) /
              3600000,
          )}{" "}
          hours after publishing the reference.
        </p>
        <p className="mt-2 break-words">
          Reference: {row.plan.reference.caption || row.plan.reference.id}
        </p>
        <details className="mt-3"><summary className="min-h-11 cursor-pointer font-semibold">Frozen observations ({row.plan.peers.length+1})</summary><ul className="max-h-72 space-y-3 overflow-y-auto pt-2">{[row.plan.reference,...row.plan.peers].map((post,index)=><li key={post.id} className="break-words"><strong>{index===0?"Reference":"Comparison"}: {number(coachValue(post,row.plan.goal))}</strong> {CONTENT_GOALS[row.plan.goal].metric}<p>{post.caption||post.id}</p><p className="text-xs text-dash-ink-secondary">Recorded {date(post.observedAt)}</p></li>)}</ul></details>
        {row.plan.draft && (
          <div className="mt-3 space-y-2 break-words">
            <strong>{row.plan.draft.hook}</strong>
            <p className="whitespace-pre-wrap">{row.plan.draft.caption}</p>
            <ol className="list-decimal pl-5">
              {row.plan.draft.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
            <p>{row.plan.draft.callToAction}</p>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className={socialButton}
            onClick={() => void copyPlan()}
          >
            Copy saved plan
          </button>
          <button
            type="button"
            className={socialButton}
            onClick={() => onUseContext(row.plan.business, row.plan.goal)}
          >
            Use this business context
          </button>
        </div>
      </details>
      {row.status === "planned" && (
        <div className="mt-4 space-y-3">
          <p className="text-sm">
            Publish your test on Facebook or Instagram, then load that post in
            Content explorer. Link a new{" "}
            {row.plan.reference.format.toLowerCase()} published after this plan
            was saved.
          </p>
          <label className="block text-sm">
            Published test post
            <select
              className={socialInput}
              value={postId}
              onChange={(e) => setPostId(e.target.value)}
              disabled={busy}
            >
              <option value="">Choose from loaded posts</option>
              {candidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.caption.slice(0, 100) || p.id}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Promotion used on this test
            <select
              className={socialInput}
              value={promotion}
              onChange={(e) => setPromotion(e.target.value)}
              disabled={busy}
            >
              <option value="unknown">Unknown / mixed</option>
              <option value="unpromoted">No paid promotion</option>
              <option value="promoted">
                Paid promotion with a similar setup
              </option>
            </select>
          </label>
          <button
            type="button"
            className={socialPrimary}
            disabled={busy || !postId}
            onClick={() =>
              void action({ action: "publish", postId, promotion })
            }
          >
            Link published post
          </button>
        </div>
      )}
      {row.status === "running" && !reviewWindow && <p role="alert" className="mt-4 text-sm text-dash-error">The linked post details could not be read. Reload the journal before reviewing.</p>}
      {row.status === "running" && reviewWindow && (
        <div className="mt-4 space-y-3">
          <p className="text-sm">
            <strong>{reviewWindow?.state === "open" ? "Review capture window open." : reviewWindow?.state === "passed" ? "Review capture window has passed." : `Review from ${date(reviewWindow!.due)}.`}</strong>{" "}
            {reviewWindow?.state === "passed"
              ? "If a comparable-age observation was recorded, you can still review it. Later lifetime totals alone are inconclusive."
              : `Capture is due between ${date(reviewWindow!.due)} and ${date(reviewWindow!.closes)}. You can also update Social Stats manually.`}
            {" "}Coach checks linked posts automatically during this window. Availability depends on Meta permissions and your active connection.
          </p>
          <div className="rounded-xl border border-dash-border p-3 text-sm space-y-3">
            <p role="status">{row.automation?.capturedAt ? `Measurement saved ${date(row.automation.capturedAt)}. It remains available even after later updates.`
              : row.automation?.state === "blocked" ? "Capture needs attention. Check your connection, account access and Meta permissions. Coach retries while the window is open."
              : row.automation?.state === "missed" ? "No comparable-age measurement was saved. The review may be inconclusive."
              : row.automation?.captureEnabled === false ? "Automatic capture paused. You can collect data manually."
              : "Automatic capture is scheduled. You do not need to keep this page open."}</p>
            <label className="flex items-start gap-2"><input type="checkbox" disabled={busy} checked={autoCapture}
              onChange={e => { const value = e.target.checked; setAutoCapture(value); void action({ action: "automation", captureEnabled: value, emailEnabled: emailReminders }).then(ok => { if (!ok) setAutoCapture(!value); }); }} />
              Automatically capture this linked post during the review window</label>
            <label className="flex items-start gap-2"><input type="checkbox" disabled={busy} checked={emailReminders}
              onChange={e => { const value = e.target.checked; setEmailReminders(value); void action({ action: "automation", captureEnabled: autoCapture, emailEnabled: value }).then(ok => { if (!ok) setEmailReminders(!value); }); }} />
              Email me when the review window opens and when the measurement is ready or missed</label>
            <p className="text-xs text-dash-ink-secondary">Reminders also appear in your notification bell. Email goes to your verified account address, never to clients. Stopping or reviewing the experiment ends reminders.</p>
          </div>
          <p className="text-xs text-dash-ink-secondary">
            The review uses recorded metrics, not self-entered performance
            numbers. It may use a retained earlier observation if it matches the
            required age. Missing measurements or changed promotion context
            produce an inconclusive result.
          </p>
          <label className="block text-sm">
            What did you actually change, and what did you notice?
            <textarea
              className={socialInput}
              minLength={10}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={busy}
            />
          </label>
          <p className="text-xs text-dash-ink-secondary">
            Review carefully: saving makes this outcome final. An observed
            improvement is not proof that the change caused it.
          </p>
          <button
            type="button"
            className={socialPrimary}
            disabled={busy || notes.trim().length < 10 || reviewWindow?.state === "scheduled"}
            onClick={() => void action({ action: "review", notes })}
          >
            Save review from recorded metrics
          </button>
        </div>
      )}
      {row.publication?.review && (
        <><Review review={row.publication.review} plan={row.plan} />
        {row.status==="completed" && <SaveReportEvidence input={{kind:"COACH",propertyId,platform,experimentId:row.id,version:row.version}}/>}</>
      )}
      {row.notes && (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm">
          <strong>Your learning:</strong> {row.notes}
        </p>
      )}
      {(row.status === "planned" || row.status === "running") && (
        <details className="mt-4 text-sm">
          <summary className="min-h-11 cursor-pointer">
            Stop this experiment
          </summary>
          <label className="block">
            Reason
            <textarea
              className={socialInput}
              value={notes}
              maxLength={2000}
              onChange={(e) => setNotes(e.target.value)}
              disabled={busy}
            />
          </label>
          <button
            type="button"
            className={`${socialButton} mt-3`}
            disabled={busy || notes.trim().length < 5}
            onClick={() => void action({ action: "stop", notes })}
          >
            Confirm stop experiment
          </button>
        </details>
      )}
      {busy && (
        <p role="status" className="mt-3 text-sm">
          Saving…
        </p>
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
    </article>
  );
}
function Review({
  review,
  plan,
}: {
  review: NonNullable<CoachPublication["review"]>;
  plan: CoachPlan;
}) {
  return (
    <div className="mt-4 rounded-xl border border-dash-border bg-dash-card p-4">
      <h5 className="font-semibold">
        {
          {
            higher: "Higher recorded result",
            lower: "Lower recorded result",
            similar: "Similar recorded result",
            inconclusive: "Inconclusive—keep learning",
          }[review.kind]
        }
      </h5>
      <p className="mt-2 text-sm">
        {CONTENT_GOALS[plan.goal].metric}: {number(review.value)} · frozen peer
        median {number(review.baseline)}
        {review.relativeDifference !== null
          ? ` · ${review.relativeDifference > 0 ? "+" : ""}${number(review.relativeDifference)}%`
          : ""}
      </p>
      <p className="mt-2 text-sm text-dash-ink-secondary">{review.reason}</p>
      {review.observation && (
        <p className="mt-2 text-xs text-dash-ink-secondary">
          Observation recorded {date(review.observation.observedAt)}.
        </p>
      )}
    </div>
  );
}
