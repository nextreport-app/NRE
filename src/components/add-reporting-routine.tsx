"use client";
import { useState, useId } from "react";
import { ReportReminderSettings } from "./report-reminder-settings";
export function AddReportingRoutine({
  clientId,
  timezone,
  now,
}: {
  clientId: string;
  timezone: string;
  now: string;
}) {
  const [open, setOpen] = useState(false),
    id = useId();
  return (
    <div className="mt-3">
      <button
        type="button"
        className="inline-flex min-h-10 items-center rounded border border-dash-border px-3 py-2 text-sm font-semibold"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {open ? "Close new routine" : "+ Add another routine"}
      </button>
      <div id={id}>
        {open && (
          <div className="mt-3">
            <ReportReminderSettings
              clientId={clientId}
              timezone={timezone}
              initial={null}
              lastSentAt={null}
              now={now}
              namedRoutine={{ name: "" }}
              onSaved={() => setOpen(false)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
