import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { adminAccess } from "@/lib/admin-access";
import { pages, type Device, type Page } from "@/lib/rum/pages";
import type { Metric } from "@/lib/rum/histograms";
import { loadSummary, receivingRelease } from "@/lib/rum/store";

export const metadata = {
  title: "Site speed (admin)",
  description: "Compare mobile and desktop experience with server response times.",
  robots: { index: false, follow: false },
};

const definitions: Record<Metric, [string, number?]> = {
  TTFB: ["Time to first byte", 800],
  FCP: ["First contentful paint", 1800],
  LCP: ["Largest contentful paint", 2500],
  INP: ["Interaction to next paint", 200],
  CLS: ["Cumulative layout shift", 100],
  load: ["Page load"],
  ready: ["GA4 figures ready on entry"],
  transition: ["In-app navigation"],
  readySPA: ["GA4 figures ready after navigation"],
  blocking: ["Time blocked by long tasks"],
  tasks: ["Long tasks"],
  document: ["Full page response"],
  route: ["In-app navigation response"],
  overview: ["GA4 saved data API"],
  update: ["GA4 refresh API"],
};
type Summary = Awaited<ReturnType<typeof loadSummary>>;
const devices: Device[] = ["mobile", "desktop"];
const selectClass = "min-h-11 w-full rounded-lg border border-dash-border bg-dash-card px-2 text-base text-dash-ink";

function display(metric: Metric, n: number | null) {
  if (n === null) return "—";
  if (metric === "CLS") return String(n / 1000);
  if (metric === "tasks") return String(n);
  return n.toLocaleString("en-US") + " ms";
}

function Results({ summary, metrics, title, note }: {
  summary: Summary; metrics: Metric[]; title: string; note: string;
}) {
  const populated = metrics.some(m => devices.some(d => summary.get(d, m).count || summary.get(d, m, true).count));
  return (
    <section className="mt-6 rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-6">
      <h2 className="text-xl font-bold">{title}</h2>
      <p className="mt-1 text-sm leading-relaxed text-dash-ink-secondary">{note}</p>
      {!populated ? <p className="mt-5 rounded-xl border border-dash-border p-4 text-sm">No measurements yet for these filters. Try a longer period or another page.</p> : (
        <div className="mt-5 divide-y divide-dash-border">
          {metrics.map(metric => {
            const [name, goal] = definitions[metric];
            return (
              <section key={metric} className="grid gap-4 py-4 lg:grid-cols-[1fr_2fr]">
                <div>
                  <h3 className="font-semibold">{name}</h3>
                  {goal && <p className="mt-1 text-sm text-dash-ink-secondary">P75 target ≤ {display(metric, goal)}</p>}
                </div>
                <div className="grid min-w-0 grid-cols-2 gap-3 tabular-nums">
                  {devices.map(d => {
                    const current = summary.get(d, metric);
                    const prior = summary.get(d, metric, true);
                    const reliable = current.count >= 30;
                    const above = goal && current.p75 != null && current.p75 > goal;
                    return (
                      <div key={d} className="min-w-0">
                        <h4 className="text-sm font-medium">{d === "mobile" ? "Mobile" : "Desktop"}</h4>
                        <p className="mt-1 text-lg font-bold sm:text-xl"><span className="sr-only">P75 </span>{display(metric, current.p75)}</p>
                        <p className="break-words text-sm text-dash-ink-secondary">
                          {current.count.toLocaleString("en-US")} {current.count === 1 ? "sample" : "samples"}
                        </p>
                        {current.count > 0 && !reliable && <p className="text-xs font-semibold">Small sample</p>}
                        {reliable && goal && <p className={`text-sm font-semibold ${above ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}>{above ? "Above target" : "Within target"}</p>}
                        {current.count + prior.count > 0 && (
                          <dl className="mt-2 text-xs leading-5 text-dash-ink-secondary sm:text-sm">
                            {([["Previous P75", prior.p75], ["Median", current.p50], ["P95", current.p95]] as const).map(([label, value]) => (
                              <div key={label} className="flex flex-wrap justify-between gap-x-2">
                                <dt>{label}</dt><dd>{display(metric, value)}</dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default async function SiteSpeedPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if ((await adminAccess(await auth())) !== "allowed") notFound();
  const q = await searchParams;
  const page = typeof q.area === "string" && Object.hasOwn(pages, q.area) ? q.area as Page : "pricing";
  const days = q.days === "1" ? 1 : q.days === "14" ? 14 : 7;
  const check = q.source === "checks";
  const release = q.release === "current" ? receivingRelease : undefined;
  const summary = await loadSummary({ page, days, check, release });
  const browser: Metric[] = ["TTFB", "LCP", "INP", "CLS", "FCP", "load", "transition", "blocking", "tasks"];
  const server: Metric[] = ["document", "route"];
  if (page === "ga4") browser.unshift("ready", "readySPA");
  if (page === "ga4" || page === "portfolio") server.push("overview");
  if (page === "ga4") server.push("update");
  return (
    <div className="nre-account-page mx-auto w-full min-w-0 max-w-5xl text-dash-ink">
      <h1 className="text-2xl font-bold">Site speed</h1>
      <p className="mt-2 text-sm leading-relaxed text-dash-ink-secondary">Compare mobile and desktop performance. Each main value is the upper bound for the fastest 75% of measurements (P75). Lower is better. A dash means no sample.</p>
      <form method="get" className="mt-5 grid items-end gap-3 rounded-2xl border border-dash-border bg-dash-card p-4 text-sm font-semibold sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1.2fr_auto]">
        <label className="grid gap-1">Page
          <select name="area" defaultValue={page} className={selectClass}>
            {Object.entries(pages).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1">Period
          <select name="days" defaultValue={days} className={selectClass}>
            <option value="1">Today</option><option value="7">Last 7 days</option><option value="14">Last 14 days</option>
          </select>
        </label>
        <label className="grid gap-1">Traffic
          <select name="source" defaultValue={check ? "checks" : "live"} className={selectClass}>
            <option value="live">Live traffic</option><option value="checks">Test traffic</option>
          </select>
        </label>
        <label className="grid gap-1">Receiving release
          <select name="release" defaultValue={release ? "current" : "all"} className={selectClass}>
            <option value="all">All releases</option><option value="current">{receivingRelease}</option>
          </select>
        </label>
        <button className="nre-account-primary min-h-11 rounded-lg bg-dash-accent px-5 text-white" type="submit">Apply</button>
      </form>
      <h2 className="mt-6 text-xl font-bold">{pages[page]} · {check ? "Test traffic" : "Live traffic"}</h2>
      <p className="mt-1 text-sm text-dash-ink-secondary">{summary.start} to {summary.today} UTC, including today so far. The previous {days === 1 ? "day starts" : "period starts"} on {summary.previous}. Treat fewer than 30 samples as preliminary.</p>
      <Results summary={summary} metrics={browser} title="Browser experience"
        note="With permission, browsers report page loads and interactions. Mobile means a viewport under 768 pixels. Full loads and in-app navigation are timed separately. Long tasks run over 50 ms. Blocking counts only the excess time during five-second observations." />
      <Results summary={summary} metrics={server} title="Server responses"
        note="Successful requests from arrival at the app through response completion, including streamed content. These exclude network travel. Device groups use browser headers. Prefetches are excluded where identified." />
      <p className="mt-5 text-sm leading-relaxed text-dash-ink-secondary">Timing values are grouped into ranges. P95 covers 95% of samples. Some browsers omit metrics. Interaction and layout results can arrive when the tab is hidden. Server counts can include repeat requests. Test traffic includes recognized automation. The receiving release is the version running when the sample arrived.</p>
    </div>
  );
}
