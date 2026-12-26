import { ShareReportBrandingHeader } from "./share-report-branding-header";
import { MetricGrid, SlideCard } from "./share-report-view";
import { ReportDownloadLink } from "./report-download-link";
import { Ga4BrandIcon, SearchConsoleBrandIcon } from "./platform-brand-icons";
import {
  preparedByCoverLine,
  reportBrandingFromShareJson,
  resolveShareBrandingDisplay,
} from "@/lib/report-branding";
import {
  chartGeometry,
  reportRange,
  type PerformanceReport,
} from "@/lib/performance-reports/model";
import {
  performanceMetricCards,
  performanceMetricGuide,
  performanceOverviewPoints,
  performanceMetricIcon,
} from "@/lib/performance-reports/design";

export function ReportSectionHeading({
  title,
  icon = "results",
}: {
  title: string;
  icon?: string;
}) {
  return (
    <h2 className="mb-4 flex items-center gap-3 text-[20px] font-bold text-ink sm:text-[24px]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/metric-icons/${icon}.png`}
        width={24}
        height={24}
        alt=""
        className="shrink-0 opacity-90"
      />
      {title}
    </h2>
  );
}
export function PerformanceReportView({
  data,
  shareToken,
  embedded = false,
  coverAsSection = embedded,
}: {
  data: PerformanceReport;
  shareToken?: string;
  coverAsSection?: boolean;
  embedded?: boolean;
}) {
  const CoverTitle = coverAsSection ? "h2" : "h1";
  const branding = reportBrandingFromShareJson(data),
    display = resolveShareBrandingDisplay(branding),
    credit = preparedByCoverLine(branding);
  return (
    <div
      className={`nre-client-report nre-performance-report ${embedded ? "" : "min-h-screen"}`}
      style={{
        fontFamily: "var(--font-inter), sans-serif",
        backgroundImage:
          "radial-gradient(circle, rgba(148,163,184,0.14) 1px, transparent 1px)",
        backgroundSize: "22px 22px",
      }}
    >
      {!embedded && (
        <ShareReportBrandingHeader
          brandingDisplay={display}
          branding={branding}
          shareToken={shareToken}
          rightSlot={
            shareToken ? (
              <ReportDownloadLink
                href={`/api/r/${shareToken}/download`}
                ariaLabel="Download PowerPoint report"
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#f5b45a] bg-[#f5b45a] px-3 py-2 text-[12px] font-semibold text-[#0b1728] sm:px-4 sm:py-2.5 sm:text-[14px]"
              >
                Download PPTX
              </ReportDownloadLink>
            ) : null
          }
        />
      )}
      <div className="mx-auto max-w-[1120px] space-y-6 px-3 py-4 sm:px-6 sm:py-6">
        <header
          className="relative isolate overflow-hidden rounded-xl border border-navy-border bg-navy-panel px-5 py-7 text-center shadow-[0_8px_32px_rgba(0,0,0,0.2)] sm:px-8 sm:py-8"
          style={{
            backgroundImage:
              "radial-gradient(ellipse at top left, rgba(24,119,242,0.15), transparent 65%), radial-gradient(ellipse at bottom right, rgba(251,176,64,0.08), transparent 60%)",
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 opacity-[0.12]"
            style={{
              backgroundImage:
                "linear-gradient(rgba(148,163,184,0.25) 1px, transparent 1px),linear-gradient(90deg,rgba(148,163,184,0.25) 1px, transparent 1px)",
              backgroundSize: "40px 40px",
            }}
          />
          <div className="inline-flex items-center gap-2 rounded-full border border-[#383e4c] bg-[#292d37] px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#adb3c0]">
            <span className="inline-flex h-7 w-7 items-center justify-center [&>svg]:h-7 [&>svg]:w-7">
              {data.source === "unified" ? <span aria-hidden="true">▥</span> : data.source === "ga4" ? (
                <Ga4BrandIcon />
              ) : (
                <SearchConsoleBrandIcon />
              )}
            </span>
            {data.source === "unified" ? "Monthly overview" : data.source === "ga4"
              ? "Google Analytics (GA4)"
              : "Google Search Console"}
          </div>
          <CoverTitle className="mt-3 break-words text-[26px] font-bold leading-tight text-ink sm:text-[34px]">
            {data.accountName}
          </CoverTitle>
          <p className="mt-2 text-sm uppercase tracking-wide text-ink-muted sm:text-base">
            {data.title}{data.source !== "unified" && " report"}
          </p>
          <p className="mt-3 text-base text-ink">{reportRange(data.current)}</p>
          <div className="mx-auto my-4 h-px w-24 bg-navy-border" />
          <p className="text-sm text-ink-muted">
            {data.source === "unified" ? "Source details and coverage below" : <>Compared with {reportRange(data.previous)}</>}
          </p>
          <p className="mt-2 break-words text-sm text-ink-muted">
            {data.propertyName} · {data.timezone}
          </p>
          {credit && <p className="mt-4 text-sm text-ink-muted">{credit}</p>}
        </header>
        <SlideCard>
          <ReportSectionHeading title="Performance overview" />
          <ol className="space-y-3">
            {performanceOverviewPoints(data.summary).map((point, index) => (
              <li
                key={index}
                className="group flex gap-4 rounded-xl border border-navy-border bg-navy-panel p-4 transition-colors hover:border-[#f5b45a] focus-within:border-[#f5b45a]"
              >
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#243857] font-bold text-ink"
                >
                  {index + 1}
                </span>
                <p className="text-[16px] leading-relaxed text-ink sm:text-[17px]">
                  {point}
                </p>
              </li>
            ))}
          </ol>
        </SlideCard>
        {data.sections.map((section) => {
          const metrics =
            section.key === "overview" ? performanceMetricCards(section) : [];
          return (
            <SlideCard key={section.key}>
              <ReportSectionHeading
                title={section.title}
                icon={
                  section.key === "overview"
                    ? "reach"
                    : section.key === "pages"
                      ? "impressions"
                      : "results"
                }
              />
              {section.description && (
                <p className="mb-4 text-sm text-ink-muted">
                  {section.description}
                </p>
              )}
              {metrics.length ? (
                <MetricGrid
                  metrics={metrics}
                  iconIds={Object.fromEntries(
                    metrics.map((m) => [m.key, performanceMetricIcon(m)]),
                  )}
                  comparisons={Object.fromEntries(
                    metrics.map((m, i) => [
                      m.key,
                      {
                        previous: section.rows[i][2] ?? "—",
                        change: section.rows[i][3] ?? "",
                      },
                    ]),
                  )}
                />
              ) : (
                <div className="overflow-x-auto rounded-lg border border-navy-border">
                  <table className="w-full min-w-[480px] border-collapse text-left text-sm">
                    <thead>
                      <tr>
                        {section.columns.map((c) => (
                          <th
                            key={c}
                            className="border-b border-navy-border bg-navy-panel px-4 py-3 text-xs font-semibold uppercase tracking-wide text-accent-orange"
                          >
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.rows.map((r, i) => (
                        <tr
                          key={i}
                          className={i % 2 === 0 ? "bg-navy" : "bg-navy-panel"}
                        >
                          {r.map((c, j) => (
                            <td
                              key={j}
                              className="border-b border-navy-border px-4 py-3 align-top text-ink"
                              style={{
                                overflowWrap: "anywhere",
                                minWidth: j === 0 ? 160 : 95,
                                maxWidth: j === 0 ? 400 : undefined,
                              }}
                            >
                              {c}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SlideCard>
          );
        })}
        {data.trend && (
          <SlideCard>
            <ReportSectionHeading
              title="Daily performance"
              icon="impressions"
            />
            <p className="mt-2 text-sm text-ink-muted">
              Each metric uses its own scale. Missing days appear as gaps.
            </p>
            {data.trend.series.map((s, index) => {
              const geometry = chartGeometry(data.trend!.points, index);
              return (
                <figure key={s.key} className="mt-5">
                  <figcaption className="font-semibold">{s.label}</figcaption>
                  <div className="mt-3 flex gap-2">
                    <div
                      className="flex w-10 shrink-0 flex-col justify-between text-right text-xs text-ink-muted"
                      aria-hidden="true"
                    >
                      {[0, 1, 2, 3, 4].map((t) => (
                        <span key={t}>
                          {new Intl.NumberFormat("en", {
                            notation: "compact",
                            maximumFractionDigits: 1,
                          }).format((geometry.max * (4 - t)) / 4)}
                        </span>
                      ))}
                    </div>
                    <svg
                      role="img"
                      aria-label={`Daily ${s.label.toLowerCase()} from ${data.current.startIso} to ${data.current.endIso}`}
                      viewBox="0 0 800 240"
                      preserveAspectRatio="none"
                      className="nre-performance-report-chart min-w-0 flex-1"
                    >
                      <title>{s.label}</title>
                      {[0, 1, 2, 3, 4].map((t) => (
                        <line
                          key={t}
                          x1="0"
                          x2="800"
                          y1={t * 60}
                          y2={t * 60}
                          stroke="#383e4c"
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                      {geometry.segments.map((segment, i) => (
                        <g key={i}>
                          <polyline
                            points={segment
                              .map((p) => `${p.x},${p.y}`)
                              .join(" ")}
                            fill="none"
                            stroke={`#${s.color}`}
                            strokeWidth="2.5"
                            vectorEffect="non-scaling-stroke"
                          />
                          {segment.map((p, j) => (
                            <circle
                              key={j}
                              cx={p.x}
                              cy={p.y}
                              r="3"
                              fill={`#${s.color}`}
                            />
                          ))}
                        </g>
                      ))}
                    </svg>
                  </div>
                  <div className="ml-12 mt-2 flex justify-between gap-2 text-xs text-ink-muted">
                    <span>{data.current.startIso}</span>
                    <span>{data.current.endIso}</span>
                  </div>
                  {!geometry.segments.length && (
                    <p className="mt-2 text-sm text-ink-muted">
                      No daily observations were available for this metric.
                    </p>
                  )}
                </figure>
              );
            })}
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer">Daily figures</summary>
              <div className="mt-3 overflow-x-auto rounded-lg border border-navy-border">
                <table className="w-full text-left">
                  <thead>
                    <tr>
                      <th className="p-2">Date</th>
                      {data.trend.series.map((s) => (
                        <th key={s.key} className="p-2">
                          {s.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.trend.points.map((p) => (
                      <tr key={p.date}>
                        <td className="p-2">{p.date}</td>
                        {p.values.map((v, i) => (
                          <td key={i} className="p-2">
                            {v == null ? "Unavailable" : v.toLocaleString("en")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </SlideCard>
        )}
        <SlideCard>
          <ReportSectionHeading
            title="Metric abbreviation guide"
            icon="impressions"
          />
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {performanceMetricGuide(data.source).map(([term, definition]) => (
              <div
                key={term}
                className="rounded-lg border border-navy-border p-4"
              >
                <dt className="font-semibold text-ink">{term}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-ink-muted">
                  {definition}
                </dd>
              </div>
            ))}
          </dl>
        </SlideCard>
        {display.footerPrimary && (
          <footer className="px-2 pb-3 text-sm text-ink-muted">
            {display.footerPrimary}
          </footer>
        )}
      </div>
    </div>
  );
}
