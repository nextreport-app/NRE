"use client";
import {automationHref} from "@/lib/report-schedules/navigation";
import Link from "next/link";
import { useState } from "react";
export function ReportClientChooser({
  clients,
  automation = false,
}: {
  clients: {
    id: string;
    accountName: string;
    activeSchedules: number;
    totalSchedules?: number;
    hasReports?: boolean;
  }[];
  automation?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);
  const scheduledClients = clients.filter((c) => c.activeSchedules > 0).length;
  const schedules = clients.reduce((n, c) => n + c.activeSchedules, 0);
  const shown = clients.filter(
    (c) =>
      c.accountName.toLowerCase().includes(query.trim().toLowerCase()) &&
      (!activeOnly || c.activeSchedules > 0),
  );
  return (
    <section className="nre-report-client-chooser rounded-2xl border border-dash-border bg-dash-card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">
        {automation ? "Report schedules by client" : "Choose a client"}
      </h2>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        {automation
          ? "Choose a client to manage schedules. For new clients, create the first Meta Ads report before scheduling drafts."
          : "Choose a client to create a report or combine saved reports for a full month."}
      </p>
      {automation && (
        <div className="nre-schedule-summary">
          <span>
            <strong>
              {scheduledClients}
            </strong>{" "}
            client{scheduledClients === 1 ? "" : "s"} with active schedules
          </span>
          <span>
            <strong>
              {schedules}
            </strong>{" "}
            active schedule{schedules === 1 ? "" : "s"}
          </span>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Find a client</span>
          <input
            className="min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-4 py-2"
            placeholder="Find a client…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {automation && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={activeOnly}
              onChange={(e) => setActiveOnly(e.target.checked)}
            />
            Active schedules only
          </label>
        )}
      </div>
      <p className="mt-3 text-xs text-dash-ink-secondary">
        {shown.length} of {clients.length} client{clients.length === 1 ? "" : "s"}
      </p>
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
                    : c.totalSchedules
                      ? `${c.totalSchedules} paused schedule${c.totalSchedules === 1 ? "" : "s"}`
                      : c.hasReports === false ? "Create your first report to get started" : "Not scheduled"}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
            {!automation && <Link className="nre-report-action-secondary" href={`/clients/${c.id}/reports/monthly/new`}>Unified monthly report</Link>}
            <Link
              className="nre-report-action-secondary"
              href={
                automation
                  ? c.hasReports === false && !(c.totalSchedules ?? c.activeSchedules) ? `/clients/${c.id}/reports/new` : automationHref(c.id,c.accountName)
                  : `/clients/${c.id}/reports/new`
              }
            >
              {automation
                ? (c.totalSchedules ?? c.activeSchedules)
                  ? "Manage schedules"
                  : c.hasReports === false ? "Create first report" : "Automate report"
                : "Create report"}{" "}
              →
            </Link>
            </div>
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
