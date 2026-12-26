"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import {
  calendarToday,
  calendarPreset,
  calendarRangeError,
  RANGE_PRESETS,
  shiftCalendarDay,
  type CalendarRange,
  type RangePreset,
} from "@/lib/date-range-presets";
import { CalendarIcon } from "../report-upload-wizard/ui/calendar-style";
const monthOf = (iso: string) => iso.slice(0, 7);
const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
let dateLabel: Intl.DateTimeFormat | undefined;
let months: string[] | undefined;
function pretty(day: string) {
  if (!day) return "Choose dates";
  dateLabel ??= new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
  return dateLabel.format(new Date(day + "T12:00:00Z"));
}
function monthLabels() {
  if (!months) {
    const formatter = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
    months = Array.from({ length: 12 }, (_, i) => formatter.format(new Date(Date.UTC(2024, i, 1))));
  }
  return months;
}
export type DateRangePickerProps = {
  value: CalendarRange;
  displayedPeriod?: CalendarRange;
  onApply: (range: CalendarRange) => void | Promise<void>;
  timezone?: string;
  minIso?: string;
  maxIso: string;
  maxDays?: number;
  label?: string;
  disabled?: boolean;
  validate?: (range: CalendarRange) => string;
  applyLabel?: string;
  note?: string;
  openRequest?: number;
};
export function DateRangePicker({
  value,
  displayedPeriod,
  onApply,
  timezone = "UTC",
  minIso,
  maxIso,
  maxDays = 90,
  label = "Date range",
  disabled = false,
  validate,
  applyLabel = "Update",
  note,
  openRequest,
}: DateRangePickerProps) {
  const id = useId(),
    trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 16, left: 16 }),
    [open, setOpen] = useState(false),
    [draft, setDraft] = useState(value),
    [preset, setPreset] = useState<RangePreset>("custom"),
    [month, setMonth] = useState(monthOf(value.startIso || maxIso)),
    [anchor, setAnchor] = useState<string | null>(null),
    [hover, setHover] = useState(""),
    [error, setError] = useState(""),
    [applying, setApplying] = useState(false);
  const today = calendarToday(timezone),
    bounds = { today, minIso, maxIso, maxDays };
  const rangeError = (range: CalendarRange) =>
    calendarRangeError(range, bounds) || validate?.(range) || "";
  function displayMonth(range: CalendarRange) {
    const start = monthOf(range.startIso || maxIso),
      end = monthOf(range.endIso || maxIso);
    return window.innerWidth > 700 && start === end
      ? shiftMonth(start, -1)
      : start;
  }
  function show() {
    const box = trigger.current?.getBoundingClientRect();
    setPosition({
      top: Math.max(
        16,
        Math.min((box?.bottom ?? 60) + 8, window.innerHeight - 560),
      ),
      left: Math.max(
        16,
        Math.min(box?.left ?? 16, document.documentElement.clientWidth - 850),
      ),
    });
    setDraft(value);
    setAnchor(null);
    setHover("");
    setError("");
    setMonth(displayMonth(value));
    setPreset(
      RANGE_PRESETS.find(
        (p) =>
          p.id !== "custom" &&
          JSON.stringify(calendarPreset(p.id, bounds)) ===
            JSON.stringify(value),
      )?.id ?? "custom",
    );
    setOpen(true);
  }
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  const previousRequest = useRef(openRequest);
  useEffect(() => {
    if (openRequest && openRequest !== previousRequest.current && !disabled) {
      previousRequest.current = openRequest;
      show();
    }
  }, [openRequest, disabled]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const outside = (event: PointerEvent) => {
      if (
        !panel.current?.contains(event.target as Node) &&
        !trigger.current?.contains(event.target as Node)
      )
        close();
    };
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      previous?.focus();
    };
  }, [open]);
  function pick(day: string) {
    setPreset("custom");
    setError("");
    if (!anchor) {
      setAnchor(day);
      setDraft({ startIso: day, endIso: day });
      setHover("");
    } else {
      setDraft({
        startIso: day < anchor ? day : anchor,
        endIso: day < anchor ? anchor : day,
      });
      setAnchor(null);
      setHover("");
    }
  }
  const selected =
    anchor && hover
      ? {
          startIso: hover < anchor ? hover : anchor,
          endIso: hover < anchor ? anchor : hover,
        }
      : draft;
  const differentPeriod = displayedPeriod && (
    displayedPeriod.startIso !== value.startIso || displayedPeriod.endIso !== value.endIso
  );
  function keyboard(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    if (e.key === "Tab") {
      const nodes = [
        ...panel.current!.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input:not(:disabled),select:not(:disabled)",
        ),
      ].filter((n) => n.getClientRects().length);
      if (!nodes.length) return;
      const first = nodes[0],
        last = nodes.at(-1)!;
      if (
        e.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === panel.current)
      ) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }
  return (
    <div className="nre-date-range-field">
      <span className="nre-date-range-label">{label}</span>
      <button
        ref={trigger}
        type="button"
        className="nre-date-range-trigger"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-describedby={id + "-dates"}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
      >
        <CalendarIcon />
        <span id={id + "-dates"}>
          {value.startIso && value.endIso
            ? `${pretty(value.startIso)} – ${pretty(value.endIso)}`
            : "Choose dates"}
        </span>
        <span aria-hidden>▾</span>
      </button>
      {differentPeriod && (
        <p className="mt-2 text-sm text-dash-ink-secondary" role="status">
          Showing saved data for {pretty(displayedPeriod.startIso)} – {pretty(displayedPeriod.endIso)}.
        </p>
      )}
      {open &&
        createPortal(
          <div className="nre-range-backdrop">
            <div
              id={id}
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-label={`Choose ${label.toLowerCase()}`}
              tabIndex={-1}
              onKeyDown={keyboard}
              className="nre-range-panel"
              style={
                {
                  "--range-top": `${position.top}px`,
                  "--range-left": `${position.left}px`,
                } as React.CSSProperties
              }
            >
              <div
                className="nre-range-presets"
                role="group"
                aria-label="Date presets"
              >
                {RANGE_PRESETS.map((p) => {
                  const range =
                      p.id === "custom" ? draft : calendarPreset(p.id, bounds),
                    reason = p.id === "custom" ? "" : rangeError(range);
                  return (
                    <button
                      type="button"
                      key={p.id}
                      aria-pressed={preset === p.id}
                      disabled={!!reason}
                      title={reason || p.label}
                      onClick={() => {
                        setPreset(p.id);
                        setAnchor(null);
                        setError("");
                        if (p.id !== "custom") {
                          setDraft(range);
                          setMonth(displayMonth(range));
                        }
                      }}
                    >
                      <span className="nre-range-radio" aria-hidden />
                      {p.label}
                    </button>
                  );
                })}
              </div>
              <div className="nre-range-main">
                <div className="nre-range-months">
                  {[0, 1].map((offset) => {
                    const current = shiftMonth(month, offset),
                      [year, m] = current.split("-").map(Number),
                      first = new Date(Date.UTC(year, m - 1, 1)),
                      count = new Date(Date.UTC(year, m, 0)).getUTCDate();
                    return (
                      <div key={offset} className="nre-range-month">
                        <div className="nre-range-month-heading">
                          <button
                            type="button"
                            aria-label={
                              offset ? "Next month" : "Previous month"
                            }
                            onClick={() =>
                              setMonth(shiftMonth(month, offset ? 1 : -1))
                            }
                          >
                            {offset ? "›" : "‹"}
                          </button>
                          <select
                            aria-label={`${offset ? "Second" : "First"} month`}
                            value={m}
                            onChange={(e) => {
                              const target = `${year}-${e.target.value.padStart(2, "0")}`;
                              setMonth(shiftMonth(target, -offset));
                            }}
                          >
                            {monthLabels().map((name, i) => (
                              <option key={i} value={i + 1}>{name}</option>
                            ))}
                          </select>
                          <select
                            aria-label={`${offset ? "Second" : "First"} year`}
                            value={year}
                            onChange={(e) =>
                              setMonth(
                                shiftMonth(
                                  `${e.target.value}-${String(m).padStart(2, "0")}`,
                                  -offset,
                                ),
                              )
                            }
                          >
                            {Array.from(
                              {
                                length: Math.max(
                                  1,
                                  Math.max(year, Number(maxIso.slice(0, 4))) -
                                    Number(
                                      (
                                        minIso ||
                                        `${Number(today.slice(0, 4)) - 10}-01-01`
                                      ).slice(0, 4),
                                    ) +
                                    1,
                                ),
                              },
                              (_, i) =>
                                Number(
                                  (
                                    minIso ||
                                    `${Number(today.slice(0, 4)) - 10}-01-01`
                                  ).slice(0, 4),
                                ) + i,
                            ).map((y) => (
                              <option key={y}>{y}</option>
                            ))}
                          </select>
                          {offset === 0 && (
                            <button
                              type="button"
                              className="nre-range-mobile-next"
                              aria-label="Next displayed month"
                              onClick={() => setMonth(shiftMonth(month, 1))}
                            >
                              ›
                            </button>
                          )}
                        </div>
                        <div
                          className="nre-range-grid"
                          role="group"
                          aria-label={current}
                        >
                          {[
                            "Sun",
                            "Mon",
                            "Tue",
                            "Wed",
                            "Thu",
                            "Fri",
                            "Sat",
                          ].map((d) => (
                            <span key={d} className="nre-range-weekday">
                              {d}
                            </span>
                          ))}
                          {Array.from({ length: first.getUTCDay() }, (_, i) => (
                            <span key={`empty-${i}`} />
                          ))}
                          {Array.from({ length: count }, (_, i) => {
                            const day = `${current}-${String(i + 1).padStart(2, "0")}`,
                              inside =
                                day >= selected.startIso &&
                                day <= selected.endIso,
                              edge =
                                day === selected.startIso ||
                                day === selected.endIso;
                            return (
                              <button
                                type="button"
                                key={day}
                                data-date={day}
                                aria-label={pretty(day)}
                                aria-pressed={inside}
                                disabled={
                                  (!!minIso && day < minIso) || day > maxIso
                                }
                                className={`${inside ? "is-in-range" : ""} ${edge ? "is-range-edge" : ""}`}
                                onPointerEnter={() => anchor && setHover(day)}
                                onClick={() => pick(day)}
                                onKeyDown={(e) => {
                                  const delta = (
                                    {
                                      ArrowLeft: -1,
                                      ArrowRight: 1,
                                      ArrowUp: -7,
                                      ArrowDown: 7,
                                    } as Record<string, number>
                                  )[e.key];
                                  if (!delta) return;
                                  e.preventDefault();
                                  const target = shiftCalendarDay(day, delta);
                                  if (
                                    (minIso && target < minIso) ||
                                    target > maxIso
                                  )
                                    return;
                                  // A second month exists in the DOM but is hidden on phones.
                                  const visibleTarget = panel.current?.querySelector(
                                    `[data-date="${target}"]`,
                                  );
                                  if (!visibleTarget?.getClientRects().length)
                                    setMonth(monthOf(target));
                                  requestAnimationFrame(() =>
                                    panel.current
                                      ?.querySelector<HTMLButtonElement>(
                                        `[data-date="${target}"]`,
                                      )
                                      ?.focus(),
                                  );
                                }}
                              >
                                {i + 1}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="nre-range-inputs">
                  <label>
                    Start date
                    <input
                      type="date"
                      aria-label="Range start date"
                      value={draft.startIso}
                      min={minIso}
                      max={maxIso}
                      onChange={(e) => {
                        setDraft({ ...draft, startIso: e.target.value });
                        setPreset("custom");
                        setAnchor(null);
                        setError("");
                      }}
                    />
                  </label>
                  <label>
                    End date
                    <input
                      type="date"
                      aria-label="Range end date"
                      value={draft.endIso}
                      min={draft.startIso || minIso}
                      max={maxIso}
                      onChange={(e) => {
                        setDraft({ ...draft, endIso: e.target.value });
                        setPreset("custom");
                        setAnchor(null);
                        setError("");
                      }}
                    />
                  </label>
                </div>
                <p className="nre-range-note">
                  {note ??
                    `Up to ${maxDays} days · available through ${pretty(maxIso)}`}
                  <br />
                  Dates shown in {timezone.replaceAll("_", " ")}.
                </p>
                {error && (
                  <p role="alert" className="nre-range-error">
                    {error}
                  </p>
                )}
                <div className="nre-range-actions">
                  <button
                    type="button"
                    className="nre-cta nre-cta-secondary"
                    disabled={applying}
                    onClick={close}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="nre-cta nre-cta-primary"
                    disabled={applying}
                    onClick={async () => {
                      const message = rangeError(draft);
                      if (message) {
                        setError(message);
                        return;
                      }
                      setApplying(true);
                      try {
                        await onApply(draft);
                        close();
                      } catch (e) {
                        setError(
                          e instanceof Error
                            ? e.message
                            : "Dates could not update.",
                        );
                      } finally {
                        setApplying(false);
                      }
                    }}
                  >
                    {applying ? "Updating…" : applyLabel}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
