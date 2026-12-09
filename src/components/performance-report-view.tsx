import { ShareReportBrandingHeader } from "./share-report-branding-header";
import {
  reportBrandingFromShareJson,
  resolveShareBrandingDisplay,
} from "@/lib/report-branding";
import {
  chartGeometry,
  reportRange,
  reportCapturedAt,
  type PerformanceReport,
} from "@/lib/performance-reports/model";
export function PerformanceReportView({
  data,
  shareToken,
  embedded = false,
}: {
  data: PerformanceReport;
  shareToken?: string;
  embedded?: boolean;
}) {
  const branding = reportBrandingFromShareJson(data),
    display = resolveShareBrandingDisplay(branding);
  return (
    <div
      className="nre-performance-report"
      style={{
        background: "#f3f7fc",
        color: "#102c54",
        minHeight: embedded ? undefined : "100vh",
      }}
    >
      {!embedded && (
        <ShareReportBrandingHeader
          brandingDisplay={display}
          branding={branding}
          shareToken={shareToken}
        />
      )}
      <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-8">
        <header className="nre-performance-report-cover rounded-2xl p-6 sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-widest">
            {data.title}
          </p>
          <h1 className="mt-3 break-words text-3xl font-bold">
            {data.accountName}
          </h1>
          <p className="mt-4 text-lg">{reportRange(data.current)}</p>
          <p className="mt-2 text-sm">
            Compared with {reportRange(data.previous)}
          </p>
          <p className="mt-5 break-all text-sm">
            {data.propertyName} · {data.timezone}
          </p>
        </header>
        <section className="rounded-2xl border border-[#d5e2f2] bg-white p-5 sm:p-7">
          <h2 className="text-xl font-semibold">Performance summary</h2>
          <p className="mt-3 text-base leading-7">{data.summary}</p>
        </section>
        {data.sections.map((s) => (
          <section
            key={s.key}
            className="rounded-2xl border border-[#d5e2f2] bg-white p-5 sm:p-7"
          >
            <h2 className="text-xl font-semibold">{s.title}</h2>
            {s.description && <p className="mt-2 text-sm">{s.description}</p>}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    {s.columns.map((c) => (
                      <th
                        key={c}
                        className="border-b border-[#d5e2f2] px-3 py-3 font-semibold"
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.rows.map((r, i) => (
                    <tr key={i}>
                      {r.map((c, j) => (
                        <td
                          key={j}
                          className="border-b border-[#e7edf6] px-3 py-3 align-top"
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
          </section>
        ))}
        {data.trend && (
          <section className="rounded-2xl border border-[#d5e2f2] bg-white p-5 sm:p-7">
            <h2 className="text-xl font-semibold">Daily performance</h2>
            <p className="mt-2 text-sm">
              Each metric uses its own scale. Missing days appear as gaps.
            </p>
            {data.trend.series.map((s, index) => {
              const geometry = chartGeometry(data.trend!.points, index);
              return (
                <figure key={s.key} className="mt-5">
                  <figcaption className="font-semibold">{s.label}</figcaption>
                  <div className="mt-3 flex gap-2">
                    <div
                      className="flex w-10 shrink-0 flex-col justify-between text-right text-xs text-[#52647d]"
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
                          stroke="#e0e7f0"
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
                  <div className="ml-12 mt-2 flex justify-between gap-2 text-xs text-[#52647d]">
                    <span>{data.current.startIso}</span>
                    <span>{data.current.endIso}</span>
                  </div>
                  {!geometry.segments.length && (
                    <p className="mt-2 text-sm">
                      No daily observations were available for this metric.
                    </p>
                  )}
                </figure>
              );
            })}
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer">Daily figures</summary>
              <div className="mt-3 overflow-x-auto">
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
          </section>
        )}
        <footer className="rounded-2xl border border-[#d5e2f2] bg-white p-5 text-sm leading-6">
          <h2 className="font-semibold">About this report</h2>
          <p className="mt-2">
            Data captured {reportCapturedAt(data.checkedAt, data.timezone)}.
          </p>
          {data.warnings.map((w, i) => (
            <p className="mt-2" key={i}>
              {w}
            </p>
          ))}
          {display.footerPrimary && (
            <p className="mt-4 font-medium">{display.footerPrimary}</p>
          )}
        </footer>
      </main>
    </div>
  );
}
