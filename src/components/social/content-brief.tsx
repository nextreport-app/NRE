"use client";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import { useEffect, useState } from "react";
import { CoachJournal, SaveCoachExperiment } from "./coach-journal";
import type { SocialPlatform, SocialContent } from "@/lib/social/model";
import {
  buildContentBrief,
  CONTENT_GOALS,
  type ContentGoal,
  type ContentFinding,
} from "@/lib/social/content-brief";
import { contentPlanSchema, type ContentPlan } from "@/lib/social/content-plan";
import { socialButton, socialInput, socialPrimary } from "./shared";
const number = (n: number) =>
  new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(n);
export function SocialContentBrief({
  items,
  propertyId,
  hasMore,
  partial,
  platform,
  loading = false,
  loadFailed = false,
  journalItems = items,
  evidenceAvailable = true,
}: {
  items: SocialContent[];
  propertyId: string;
  hasMore: boolean;
  partial: boolean;
  platform: SocialPlatform;
  loading?: boolean;
  loadFailed?: boolean;
  journalItems?: SocialContent[];
  evidenceAvailable?: boolean;
}) {
  const [savedBusiness, setSavedBusiness] = useState("");
  const [goal, setGoal] = useState<ContentGoal>("engagement");
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const brief = buildContentBrief(evidenceAvailable ? items : [], goal, clock);
  return (
    <section
      className="nre-content-brief mb-5 rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-6"
      id="social-content-brief"
      aria-labelledby="content-brief-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-dash-accent">
            Content Coach · Beta
          </p>
          <h2 id="content-brief-heading" className="mt-2 text-xl font-bold">
            What’s working for you?
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-dash-ink-secondary">
            Choose a goal and compare your posts. Plan one change to test next,
            then save the experiment to keep your plan and draft when you refresh.
          </p>
        </div>
        <label className="w-full text-sm font-medium sm:w-auto">
          My content goal
          <select
            className={socialInput}
            value={goal}
            onChange={(e) => setGoal(e.target.value as ContentGoal)}
          >
            {Object.entries(CONTENT_GOALS).map(([key, value]) => (
              <option key={key} value={key}>
                {value.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {evidenceAvailable && !loading && !loadFailed && items.length > 0 && (
      <p className="mt-4 text-sm leading-relaxed text-dash-ink-secondary">
        {brief.eligible} of {brief.loaded} posts qualify for this comparison.{" "}
        {brief.loaded >= 100
          ? "Analysis is limited to these 100 posts; narrow the dates for a more focused comparison. "
          : ""}{" "}
        {hasMore
          ? "More posts are available: load more below to broaden the comparison. "
          : ""}
        {partial ? "Some metrics are unavailable. " : ""}Post counters are
        lifetime totals and may combine paid and organic activity. Promotion
        spend and audience exposure are not controlled.
      </p>
      )}
      {loadFailed ? (
        <p role="status" className="mt-4 text-sm">
          Posts could not load. <a className="underline" href="#content-explorer">Check the content explorer</a> to retry.
        </p>
      ) : !evidenceAvailable ? (
        <p role="status" className="mt-4 text-sm text-dash-ink-secondary">
          Choose All activity and a post format other than Stories to compare content evidence.
          Your saved experiments remain available below.
        </p>
      ) : loading ? (
        <p role="status" className="mt-4 text-sm">
          Loading content evidence…
        </p>
      ) : !items.length ? (
        <p role="status" className="mt-4 text-sm">
          No posts to compare. Try another date range or <a className="underline" href="#content-explorer">review the content filters</a>.
        </p>
      ) : brief.finding ? (
        <ContentFindingPanel
          key={JSON.stringify([
            propertyId,
            goal,
            brief.finding.post.id,
            brief.finding.post.observedAt,
            brief.finding.value,
            brief.finding.baseline,
          ])}
          business={savedBusiness}
          onBusinessChange={setSavedBusiness}
          finding={brief.finding}
          goal={goal}
          propertyId={propertyId}
          contentIds={items.map((item) => item.id)}
          next={brief.next}
          measure={brief.measure}
        />
      ) : (
        <div className="mt-4 rounded-xl border border-dash-border bg-dash-bg p-4">
          <h3 className="font-semibold">
            No clear pattern yet
          </h3>
          <p className="mt-2 text-sm leading-relaxed">{brief.next}</p>
          <p className="mt-2 text-sm text-dash-ink-secondary">
            Compare posts from the same platform and format, published 3–30 days ago
            and checked in the last 24 hours. Website interest uses link clicks only.
          </p>
        </div>
      )}
      <CoachJournal
        key={`${propertyId}:${platform}`}
        propertyId={propertyId}
        platform={platform}
        items={journalItems}
        now={clock}
        onUseContext={(business, goal) => {
          setSavedBusiness(business);
          setGoal(goal);
        }}
      />
    </section>
  );
}
function ContentFindingPanel({
  business,
  onBusinessChange,
  finding,
  goal,
  propertyId,
  contentIds,
  next,
  measure,
}: {
  business: string;
  onBusinessChange: (value: string) => void;
  finding: ContentFinding;
  goal: ContentGoal;
  propertyId: string;
  contentIds: string[];
  next: string;
  measure: string;
}) {
  const [draftResult, setDraftResult] = useState<{ business: string; plan: ContentPlan } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const plan = draftResult?.business === business ? draftResult.plan : null;
  const metric = CONTENT_GOALS[goal].metric;
  async function draft() {
    setBusy(true);
    setError("");
    setNotice("");
    setDraftResult(null);
    try {
      const response = await fetchWithTimeout(
        `/api/social/properties/${encodeURIComponent(propertyId)}/content-plan`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: finding.post.platform,
            goal,
            business,
            contentIds: [...new Set(contentIds)].slice(0, 100),
            referenceId: finding.post.id,
          }),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error ?? "Could not prepare a draft. Try again.");
      const parsed = contentPlanSchema.safeParse(data.plan);
      if (!parsed.success)
        throw Error("The draft could not be read. Try again.");
      setDraftResult({ business, plan: parsed.data });
    } catch (e) {
      setError(requestErrorMessage(e, "Could not prepare a draft."));
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        [
          `Content experiment: ${CONTENT_GOALS[goal].label}`,
          `Reference: ${finding.post.permalink ?? finding.post.id}`,
          `Observed: ${number(finding.value)} ${metric}; median ${number(finding.baseline)} across ${finding.peers.length} other similar-age ${finding.post.format.toLowerCase()} posts.`,
          `Next action: ${next}`,
          `Review: ${measure} Wait until the new post reaches the same age as the reference (about ${Math.round(finding.ageHours)} hours).`,
          "Tentative observation, not causal proof. Keep a record of paid promotion and other changes. Do not increase spend based on this comparison alone.",
          ...(plan
            ? [
                `Draft hook: ${plan.hook}`,
                `Draft caption: ${plan.caption}`,
                ...plan.steps,
                `Call to action: ${plan.callToAction}`,
              ]
            : []),
        ].join("\n\n"),
      );
      setNotice(
        "Test brief copied. Save it with your notes and return to compare the next post.",
      );
    } catch {
      setNotice(
        "Copy is unavailable. You can select the brief text on this page.",
      );
    }
  }
  return (
    <div className="mt-5 space-y-4">
      <div className="rounded-xl border border-dash-border bg-dash-bg p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">
            A stronger recorded result worth testing
          </h3>
          <span className="rounded-full bg-blue-500/10 px-3 py-1 text-xs font-semibold">
            Tentative · {finding.peers.length + 1} posts
          </span>
        </div>
        <p className="mt-3 text-sm leading-relaxed">
          This {finding.post.format.toLowerCase()} recorded{" "}
          <strong>
            {number(finding.relativeDifference)}% higher {metric}
          </strong>{" "}
          than the median of {finding.peers.length} other posts of the same
          format and platform, at a similar age.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-dash-border bg-dash-card p-4">
            <p className="text-xs font-semibold text-dash-ink-secondary">
              Reference post
            </p>
            <p className="mt-2 break-words text-sm">
              {finding.post.caption.slice(0, 240) || "No caption available"}
            </p>
            <p className="mt-3 text-2xl font-bold tabular-nums">
              {number(finding.value)}
            </p>
            <p className="text-xs text-dash-ink-secondary">{metric}</p>
            {finding.post.permalink && (
              <a
                className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-dash-accent"
                href={finding.post.permalink}
                target="_blank"
                rel="noopener noreferrer"
              >
                Inspect reference post ↗
              </a>
            )}
          </div>
          <div className="rounded-xl border border-dash-border bg-dash-card p-4">
            <p className="text-xs font-semibold text-dash-ink-secondary">
              Comparison median
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums">
              {number(finding.baseline)}
            </p>
            <p className="text-xs text-dash-ink-secondary">
              {metric} · {finding.peers.length} other posts
            </p>
            <details className="mt-3 text-sm">
              <summary className="min-h-11 cursor-pointer font-semibold">
                Inspect comparison posts
              </summary>
              <ul className="mt-2 space-y-2">
                {finding.peers.map((post) => (
                  <li key={post.id} className="break-words">
                    {post.permalink ? (
                      <a
                        href={post.permalink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-dash-accent underline"
                      >
                        {post.caption.slice(0, 80) || "Open post"} ↗
                      </a>
                    ) : (
                      post.caption.slice(0, 80) || "Post without a public link"
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </div>
        </div>
        <details className="mt-3 text-xs leading-relaxed text-dash-ink-secondary">
          <summary className="min-h-11 cursor-pointer font-semibold">
            How this comparison works
          </summary>
          <p>
            This is a descriptive comparison of loaded posts, not a statistical
            test or proof that a creative element caused the difference. Reach,
            distribution, promotion and audience may differ. Interactions and
            clicks are actions, not unique people. Post ages are within one day
            for recent content, or two days once both posts are at least a week
            old.
          </p>
        </details>
      </div>
      <div className="rounded-xl border border-dash-border p-4 sm:p-5">
        <h3 className="font-semibold">One experiment to try next</h3>
        <p className="mt-2 text-sm leading-relaxed">{next}</p>
        <p className="mt-3 text-sm leading-relaxed">
          <strong>How to review it:</strong> {measure} Compare after roughly{" "}
          {Math.round(finding.ageHours)} hours, when the new post is a similar
          age. If reach or measurement is still too limited, wait rather than
          declaring success.
        </p>
        <details className="mt-4">
          <summary className="min-h-11 cursor-pointer text-sm font-semibold text-dash-accent">
            Help me draft the next post with AI
          </summary>
          <label className="mt-3 block text-sm font-medium">
            What do you offer, who is it for, and what can you realistically
            create?
            <textarea
              className={`${socialInput} mt-2 min-h-24 w-full`}
              maxLength={1000}
              disabled={busy}
              value={business}
              onChange={(e) => {
                onBusinessChange(e.target.value);
                setDraftResult(null);
              }}
              placeholder="For example: reporting software for small agencies. I can record a short screen demonstration."
            />
          </label>
          <p className="mt-2 text-xs text-dash-ink-secondary">
            Uses this business description, the reference caption and saved
            reviews for this goal to create an AI draft. Review claims and
            wording before publishing. Nothing is posted automatically.
          </p>
          <button
            type="button"
            className={`${socialPrimary} mt-3`}
            disabled={busy || business.trim().length < 10}
            onClick={() => void draft()}
          >
            {busy ? "Drafting your experiment…" : "Draft my next post"}
          </button>
        </details>
        {error && (
          <p role="alert" className="mt-3 text-sm text-dash-error">
            {error}
          </p>
        )}
        {plan && (
          <div
            className="mt-4 space-y-3 rounded-xl border border-dash-border bg-dash-bg p-4"
            aria-label="AI content draft"
          >
            <h4 className="font-semibold">
              Draft to review—not a performance prediction
            </h4>
            <p className="break-words text-sm">
              <strong>Opening:</strong> {plan.hook}
            </p>
            <p className="whitespace-pre-wrap break-words text-sm">
              {plan.caption}
            </p>
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              {plan.steps.map((step, index) => (
                <li key={index}>{step}</li>
              ))}
            </ol>
            <p className="break-words text-sm">
              <strong>Call to action:</strong> {plan.callToAction}
            </p>
          </div>
        )}
        <SaveCoachExperiment
          propertyId={propertyId}
          finding={finding}
          goal={goal}
          contentIds={contentIds}
          business={business}
          onBusinessChange={(value) => {
            onBusinessChange(value);
            setDraftResult(null);
          }}
          draft={plan}
        />
        <button
          type="button"
          className={`${socialButton} mt-4`}
          onClick={() => void copy()}
        >
          Copy experiment brief
        </button>
        {notice && (
          <p role="status" className="mt-2 text-sm">
            {notice}
          </p>
        )}
      </div>
    </div>
  );
}
