"use client";
import { ReportingAutomationLink } from "./reporting-automation-link";
import { useId, useState } from "react";
import Link from "next/link";
import { ReportReminderSettings } from "./report-reminder-settings";
import type { ReminderView } from "@/lib/report-reminders/model";
export function ReportingRoutineEditor({
  clientId,
  timezone,
  initial,
  lastSentAt,
  now,
  initiallyOpen,
  automationUrl,
  namedRoutine,
}: {
  clientId: string;
  timezone: string;
  initial: ReminderView | null;
  lastSentAt: string | null;
  now: string;
  initiallyOpen: boolean;
  automationUrl: string;
  namedRoutine?: { id: string; name: string };
}) {
  const [open, setOpen] = useState(initiallyOpen),
    id = useId();
  return (
    <div className="mt-4 border-t border-dash-border pt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        className="flex min-h-10 items-center gap-2 text-sm font-semibold"
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
        {initial ? "Edit maintenance task" : "Set up maintenance task"}
      </button>
      <div id={id} hidden={!open}>
        {open && (
          <>
            <ReportReminderSettings
              key={initial?.cycleToken ?? "new"}
              clientId={clientId}
              timezone={timezone}
              initial={initial}
              lastSentAt={lastSentAt}
              now={now}
              namedRoutine={namedRoutine}
            />
            {initial && (
              <ReportingAutomationLink
                clientId={clientId}
                routineId={namedRoutine?.id}
              />
            )}
            <Link
              className="mt-4 inline-flex min-h-10 items-center rounded border border-dash-border px-3 py-2 text-sm font-semibold"
              href={automationUrl}
            >
              Automation settings
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
