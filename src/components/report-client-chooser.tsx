"use client";
import Link from "next/link";
import { useState } from "react";
export function ReportClientChooser({
  clients,
  automation = false,
}: {
  clients: { id: string; accountName: string; activeSchedules: number }[];
  automation?: boolean;
}) {
  const [query, setQuery] = useState("");
  const shown = clients.filter((c) =>
    c.accountName.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section className="nre-report-client-chooser rounded-2xl border border-dash-border bg-dash-card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">
        {automation ? "Client automations" : "Choose a client"}
      </h2>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        {automation
          ? "Set up or manage recurring reports. Prepared drafts appear in Scheduled reports for review and sending."
          : "Select the client for your new report."}
      </p>
      <label className="mt-4 block">
        <span className="sr-only">Find a client</span>
        <input
          className="min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-4 py-2"
          placeholder="Find a client…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <ul className="mt-4 divide-y divide-dash-border">
        {shown.map((c) => (
          <li
            key={c.id}
            className="flex flex-wrap items-center justify-between gap-3 py-4"
          >
            <div>
              <h3 className="break-words font-semibold">{c.accountName}</h3>
              {automation && (
                <p className="mt-1 text-sm text-dash-ink-secondary">
                  {c.activeSchedules
                    ? `${c.activeSchedules} active schedule${c.activeSchedules === 1 ? "" : "s"}`
                    : "No active schedules"}
                </p>
              )}
            </div>
            <Link
              className="nre-report-action-secondary"
              href={
                automation
                  ? `/reports?tab=automation&client=${encodeURIComponent(c.id)}`
                  : `/clients/${c.id}/reports/new`
              }
            >
              {automation ? "Manage schedules" : "Create report"} →
            </Link>
          </li>
        ))}
      </ul>
      {!shown.length && (
        <p className="py-5 text-sm text-dash-ink-secondary">
          {clients.length
            ? "No matching clients."
            : "Add a client in My Clients before setting up reports."}
        </p>
      )}
    </section>
  );
}
