import type { InsightStory } from "@/lib/performance-monitor/insight-stories";
export function MetaInsightStories({
  stories,
  title = "At a glance",
  scope,
  showAll = false,
}: {
  stories: InsightStory[];
  title?: string;
  scope?: string;
  showAll?: boolean;
}) {
  if (!stories.length) return null;
  const render = (story: InsightStory, index: number) => (
    <div
      key={`${story.title}:${index}`}
      className={index ? "mt-3 border-t border-dash-border pt-3" : ""}
    >
      <h5 className="text-sm font-semibold text-dash-accent">{story.title}</h5>
      <p className="mt-1 break-words text-base font-medium leading-7 text-dash-ink">
        {story.text}
      </p>
    </div>
  );
  return (
    <aside
      aria-label={title}
      className="nre-meta-story my-4 rounded-xl border border-dash-border bg-dash-card p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-lg font-bold">{title}</h4>
        {scope && (
          <span className="text-xs text-dash-ink-secondary">{scope}</span>
        )}
      </div>
      {(showAll ? stories : stories.slice(0, 1)).map(render)}
      {!showAll && stories.length > 1 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-dash-accent">
            More performance insights ({stories.length - 1})
          </summary>
          {stories.slice(1).map(render)}
        </details>
      )}
    </aside>
  );
}
