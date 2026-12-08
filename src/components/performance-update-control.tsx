"use client";
import { useEffect, useState } from "react";
export function performanceIsRecent(
  checkedAt: string | undefined | null,
  now = Date.now(),
) {
  const at = Date.parse(checkedAt ?? "");
  return Number.isFinite(at) && at <= now && now - at < 5 * 60_000;
}
export function PerformanceUpdateControl({
  busy = false,
  dirty = false,
  valid = false,
  checkedAt,
  disabled = false,
  onClick,
  type = "button",
}: {
  busy?: boolean;
  dirty?: boolean;
  valid?: boolean;
  checkedAt?: string | null;
  disabled?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  const [, tick] = useState(0);
  useEffect(() => {
    const at = Date.parse(checkedAt ?? "");
    if (!Number.isFinite(at)) return;
    const remaining = at + 5 * 60_000 - Date.now();
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => tick((v) => v + 1), remaining + 1);
    return () => window.clearTimeout(timer);
  }, [checkedAt]);
  const current = !dirty && valid && performanceIsRecent(checkedAt),
    label = busy ? "Updating…" : current ? "Up to date ✓" : "Update";
  return (
    <div className="nre-performance-update flex flex-wrap items-center gap-3">
      {dirty && !busy && (
        <span className="text-xs text-dash-ink-secondary">
          Changes not applied
        </span>
      )}
      <button
        type={type}
        disabled={disabled || busy || current}
        onClick={onClick}
        title={
          current
            ? "This view was updated recently. Change your selections to apply a different view."
            : undefined
        }
        className={`inline-flex min-h-11 items-center justify-center rounded-xl border px-5 py-2.5 text-sm font-semibold disabled:cursor-default ${current ? "nre-performance-current border-emerald-200 bg-emerald-50 text-emerald-800" : "border-transparent bg-dash-accent text-white disabled:opacity-50"}`}
      >
        {label}
      </button>
    </div>
  );
}
