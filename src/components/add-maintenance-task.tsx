"use client";
import { useState } from "react";
import { ReportReminderSettings } from "./report-reminder-settings";
import type { ReminderView } from "@/lib/report-reminders/model";

type Client = { id: string; name: string; timezone: string; initial: ReminderView | null; lastSentAt: string | null };
export function AddMaintenanceTask({ clients, now }: { clients: Client[]; now: string }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const client = clients.find(c => c.id === selected);
  return <section className="nre-maintenance-create mb-5 rounded-xl border border-dash-border p-4">
    <button type="button" className="nre-report-action-secondary" aria-expanded={open} aria-controls="maintenance-create" onClick={() => setOpen(!open)}>{open ? "Close" : "+ Add maintenance task"}</button>
    {open && <div id="maintenance-create" className="mt-4 space-y-4">
      <p className="text-sm text-dash-ink-secondary">Choose a client, report and next due date. This creates a reminder, not an automated report.</p>
      <label className="block text-sm font-medium">Client
        <select aria-label="Client" className="mt-1 block min-h-11 w-full rounded-lg border border-dash-border bg-dash-card px-3" value={selected} onChange={e => setSelected(e.target.value)}>
          <option value="">Choose client</option>
          {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {client && <ReportReminderSettings key={client.id} clientId={client.id} timezone={client.timezone} initial={null} lastSentAt={client.lastSentAt} now={now} namedRoutine={client.initial ? {name:""} : undefined} onSaved={() => {setOpen(false);setSelected("");}} />}
    </div>}
  </section>;
}
