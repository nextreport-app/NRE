"use client";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useWizardContext } from "../wizard-context";
import { canOfferReportAutomation, hasReportAutomation } from "@/lib/report-schedules/offer";
import { formatSchedulePeriod, localDate, localTimeToUtc, nextScheduledAt } from "@/lib/report-schedules/calendar";
import { previousCompleteMonth } from "@/lib/nre/report-period-selection";
import { formatUnambiguousDate } from "@/lib/client-date-format";
import { WizardDatePicker } from "./wizard-date-picker";
const dayCount = (p: { startIso: string; endIso: string } | null) =>
  p
    ? Math.min(
        31,
        Math.max(
          1,
          Math.round(
            (Date.parse(p.endIso) - Date.parse(p.startIso)) / 86400000,
          ) + 1,
        ),
      )
    : 7;
const field =
  "mt-1 block min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-3 py-2 text-dash-ink";
export function WizardScheduleReport({
  afterGeneration = false,
}: {
  afterGeneration?: boolean;
}) {
  const w = useWizardContext();
  const creationRequestId = useRef<string | null>(null);
  const [open, setOpen] = useState(!afterGeneration),
    [saved, setSaved] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [initialFirst] = useState(() =>
      w.automationSettings?.anchorDate ?? localDate(
        w.automationSettings ? nextScheduledAt(w.automationSettings) : new Date(Date.now() + 86400000),
        w.clientTimezone,
      ),
    );
  const [first, setFirst] = useState(initialFirst),
    [time, setTime] = useState(w.automationSettings?.time ?? "10:00");
  const [frequency, setFrequency] = useState(
      w.automationSettings?.intervalDays
        ? [1, 7, 14, 30].includes(w.automationSettings.intervalDays)
          ? String(w.automationSettings.intervalDays)
          : "custom"
        : (w.automationSettings?.cadence ?? w.reportType) === "MONTHLY"
          ? "monthly"
          : w.automationSettings?.cadence === "DAILY" ? "1"
          : w.automationSettings?.cadence === "FORTNIGHTLY" ? "14" : "7",
    ),
    [custom, setCustom] = useState(
      String(w.automationSettings?.intervalDays ?? 3),
    ),
    [monthsBack, setMonthsBack] = useState<1 | 2>(w.automationSettings?.monthsBack ?? 1),
    [days, setDays] = useState(
      String(
        w.automationSettings?.reportDays ??
          (w.reportType === "MONTHLY"
            ? 30
            : w.reportType === "COMPARISON"
              ? dayCount(w.comparisonPeriodA)
              : w.customStart && w.customEnd
                ? dayCount({ startIso: w.customStart, endIso: w.customEnd })
                : dayCount(w.weeklyRangeIso)),
      ),
    ),
    [recipients, setRecipients] = useState(
      w.automationSettings?.recipients.join(", ") ?? "",
    );
  const [reviewed, setReviewed] = useState(false),
    [waitingForService, setWaitingForService] = useState(false);
  const calendarMonthly = w.reportType === "MONTHLY" && frequency === "monthly";
  const monthDay = w.automationSettings && first === initialFirst
    ? w.automationSettings.monthDay : Number(first.slice(-2));
  const { automationSettings, clientTimezone } = w;
  const preview = useMemo(() => {
    if (!calendarMonthly || !first || !time) return null;
    // An edited schedule can have an original start date years before its next run.
    const due = automationSettings && first === initialFirst
      ? nextScheduledAt({ ...automationSettings, cadence: "MONTHLY", intervalDays: undefined,
          anchorDate: first, monthDay, time, timezone: clientTimezone })
      : localTimeToUtc(first, time, clientTimezone);
    return {
      date: localDate(due, clientTimezone),
      range: formatSchedulePeriod(previousCompleteMonth(due, clientTimezone, monthsBack)),
    };
  }, [automationSettings, calendarMonthly, clientTimezone, first, initialFirst, monthDay, monthsBack, time]);
  const offerKey = `${w.clientId}:${w.reportType}`;
  const supported = !w.recoveredReport?.standalone && canOfferReportAutomation(w.platform, w.reportType, w.reportSelection);
  const [offer, setOffer] = useState<{key:string; status:"available" | "existing" | "error"} | null>(null);
  useEffect(() => {
    if (!afterGeneration || !supported) return;
    const controller = new AbortController();
    void fetchWithTimeout(`/api/clients/${encodeURIComponent(w.clientId)}/report-schedules`, {cache:"no-store", signal:controller.signal})
      .then(async r => {if (!r.ok) throw Error(); return r.json();})
      .then(data => {if (!controller.signal.aborted) setOffer({key:`${w.clientId}:${w.reportType}`,status:hasReportAutomation(w.reportType, data.schedules) ? "existing" : "available"});})
      .catch(() => {if (!controller.signal.aborted) setOffer({key:`${w.clientId}:${w.reportType}`,status:"error"});});
    return () => controller.abort();
  }, [afterGeneration, supported, w.clientId, w.reportType]);
  const configuration = afterGeneration
    ? w.automationReportConfiguration
    : w.schedulingConfiguration();
  if (w.platform !== "META") return null;
  if (afterGeneration && !supported) return null;
  if (afterGeneration && !saved && (offer?.key !== offerKey || offer.status !== "available")) return null;
  if (afterGeneration && (w.dataSourceMode !== "api" || w.recoveredReport))
    return (
      <section className="nre-automation-offer nre-automation-offer-compact">
        <div>
          <h2>Want to automate this report next time?</h2>
          <p>
            {w.recoveredReport ? "Choose the data source and settings for this report." : "Connect Meta Ads to refresh data automatically."}
          </p>
        </div>
        <Link
          href={`/clients/${w.clientId}/reports/new?automate=${w.reportType === "MONTHLY" ? "MONTHLY" : "WEEKLY"}&reportType=${w.reportType}`}
          className="nre-automation-offer-link"
        >
          Automate now →
        </Link>
      </section>
    );
  if (!open)
    return (
      <section className="nre-automation-offer nre-automation-offer-compact">
        <div>
          <h2>Want to automate this report next time?</h2>
          <p>
            Reuse these settings with fresh Meta Ads data.
          </p>
        </div>
        <button
          className="nre-automation-offer-link"
          onClick={() => setOpen(true)}
        >
          Automate now →
        </button>
      </section>
    );
  if (saved)
    return (
      <section className="nre-automation-success" role="status">
        <h2>
          {waitingForService ? "Schedule saved" : "Report scheduled"} for{" "}
          {w.clientName}
        </h2>
        {waitingForService && (
          <p role="status">
            Your setup is saved, but automatic preparation is waiting for the
            scheduling service to reconnect. No draft will be prepared until the
            service is available.
          </p>
        )}
        <p>
          {preview
            ? `Next draft on ${formatUnambiguousDate(preview.date)} at ${time} · ${w.clientTimezone}, covering ${preview.range}. `
            : `Chosen first preparation: ${first} at ${time} · ${w.clientTimezone}. `}
          We’ll email you when the draft is ready. You review it and click Send.
        </p>
        <Link
          className="nre-report-action-primary"
          href={`/clients/${w.clientId}/schedules`}
        >
          Done
        </Link>
      </section>
    );
  const configurationReady = !!configuration?.campaignNames.length;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const config = afterGeneration
        ? w.automationReportConfiguration
        : w.schedulingConfiguration();
      if (!config?.campaignNames.length || !w.uploadSessionId)
        throw Error(
          "Sync current Meta Ads data and review the campaign and metric steps first.",
        );
      const interval =
        frequency === "custom" ? Number(custom) : Number(frequency);
      creationRequestId.current ??= crypto.randomUUID();
      const r = await fetchWithTimeout(`/api/clients/${w.clientId}/report-schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "saveWizardSchedule",
          replacesScheduleId: w.automationScheduleId,
          requestId: creationRequestId.current,
          uploadSessionId: w.uploadSessionId,
          reviewed: true,
          settings: {
            ...config,
            cadence: frequency === "monthly" ? "MONTHLY" : "WEEKLY",
            ...(frequency !== "monthly" ? { intervalDays: interval } : {}),
            anchorDate: first,
            monthDay,
            weekday: w.automationSettings && first === initialFirst ? w.automationSettings.weekday : new Date(first + "T12:00Z").getUTCDay(),
            time,
            timezone: w.clientTimezone,
            reportType: w.reportType,
            ...(calendarMonthly
              ? monthsBack === 2 ? { monthsBack } : {}
              : { reportDays: Number(days) }),
            recipients: recipients
              .split(/[,;\n]/)
              .map((v) => v.trim())
              .filter(Boolean),
          },
        }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error ?? "Could not save this schedule.");
      setWaitingForService(!!data.waitingForService);
      w.markScheduleSaved();
      setSaved(true);
    } catch (e) {
      setError(
        requestErrorMessage(e, "Could not save this schedule."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="nre-schedule-form space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider">
          Final step · Automate reporting
        </p>
        <h2 className="mt-2 text-xl font-bold">
          When should we prepare {w.clientName}’s report?
        </h2>
        <p className="mt-2 text-sm">
          Your selected campaigns, objectives, metrics and report design are
          reused. Reports stay private drafts until you review and send.
        </p>
      </div>
      {w.dataSourceMode !== "api" ? (
        <p role="alert">
          Automatic reports require Meta Ads API data. CSV uploads cannot
          refresh automatically. Go back to Import and sync from Meta Ads.
        </p>
      ) : !supported ? (
        <p role="alert">
          Choose Weekly, Monthly, Daily tables or Compare on Import to schedule
          recurring reports.
        </p>
      ) : null}
      {!configurationReady && (
        <div role="alert" className="rounded-xl border border-dash-border p-4 text-sm">
          <p>This report’s automation settings could not be restored. Your generated report is safe. Review the setup before scheduling.</p>
          <button type="button" className="nre-report-action-secondary mt-3" onClick={() => w.setStep(w.uploadSessionId ? 2 : 1)}>
            {w.uploadSessionId ? "Review campaigns and metrics" : "Return to Import"}
          </button>
        </div>
      )}
      {configurationReady && <section className="rounded-xl border border-dash-border p-4 text-sm">
        <h3 className="font-semibold">Your report settings</h3>
        <p>
          {w.reportTypeLabel()} · {configuration?.campaignNames.length ?? 0}{" "}
          {configuration?.campaignNames.length === 1 ? "campaign" : "campaigns"}
        </p>
        <ul className="mt-2 list-disc pl-5">
          {configuration?.campaignNames.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
        <p className="mt-2">
          Metrics:{" "}
          {w.reportType === "COMPARISON"
            ? configuration?.wizardOptions.comparisonMetricKeys?.join(", ")
            : w.reportType === "DAY_BREAKDOWN"
              ? "Daily delivery and objective results, with your selected additional metrics"
              : configuration?.wizardOptions.selectedMetrics
                ?.map((m) => m.label)
                .join(", ")}
        </p>
        <p>Campaign objectives and design are saved with this schedule.</p>
      </section>}
      <div className="grid gap-4 sm:grid-cols-2">
        <WizardDatePicker
          label={w.automationSettings ? "Schedule start date" : "First report date"}
          value={first}
          onChange={(date) => { setFirst(date); setReviewed(false); }}
          minIso={localDate(new Date(), w.clientTimezone)}
          showYear
        />
        <label>
          Preparation time
          <input
            className={field}
            type="time"
            required
            value={time}
            onChange={(e) => { setTime(e.target.value); setReviewed(false); }}
          />
          <small>{w.clientTimezone} · account timezone</small>
        </label>
        <label>
          Repeat
          <select
            className={field}
            value={frequency}
            onChange={(e) => { setFrequency(e.target.value); setReviewed(false); }}
          >
            <option value="1">Every day</option>
            <option value="7">Every 7 days</option>
            <option value="14">Every 14 days</option>
            <option value="30">Every 30 days</option>
            <option value="monthly">Every calendar month</option>
            <option value="custom">Every X days…</option>
          </select>
        </label>
        {frequency === "custom" && (
          <label>
            Days between reports
            <input
              className={field}
              type="number"
              min={1}
              max={31}
              required
              value={custom}
              onChange={(e) => { setCustom(e.target.value); setReviewed(false); }}
            />
          </label>
        )}
        {calendarMonthly ? (
          <label>
            Reporting period
            <select
              className={field}
              value={monthsBack}
              onChange={(e) => {
                setMonthsBack(e.target.value === "2" ? 2 : 1);
                setReviewed(false);
              }}
            >
              <option value="1">Previous month</option>
              <option value="2">Month before last</option>
            </select>
          </label>
        ) : (
          <label>
            Each report covers the previous
            <input
              className={field}
              type="number"
              min={1}
              max={31}
              required
              value={days}
              onChange={(e) => { setDays(e.target.value); setReviewed(false); }}
            />
            <small>
              Complete days · excludes the preparation day
              {w.reportType === "COMPARISON"
                ? " · compared with the preceding equal-length window"
                : ""}
            </small>
          </label>
        )}
      </div>
      {frequency === "monthly" && (
        <p className="text-sm">
          Repeats on day {monthDay} of each month. Shorter months
          use their last day.
        </p>
      )}
      <label className="block">
        Client recipients
        <input
          className={field}
          required
          type="text"
          placeholder="client@example.com, teammate@example.com"
          value={recipients}
          onChange={(e) => { setRecipients(e.target.value); setReviewed(false); }}
        />
        <small>
          Up to 5 addresses. Your account email receives the draft-ready
          reminder.
        </small>
      </label>
      <div className="rounded-xl border border-dash-border p-4 text-sm">
        <strong>What happens next</strong>
        <p>
          <span aria-live="polite">
            {preview
              ? <>On {formatUnambiguousDate(preview.date)} at {time}, we’ll prepare a draft covering <strong>{preview.range}</strong>.</>
              : <>On {first} at {time}, we’ll fetch fresh data and prepare the report.</>}
          </span>{" "}
          You’ll receive an email and a notification. After your review, Send
          emails the client a short message with the PPTX attached, a browser
          report link and a Google Slides link when available.
        </p>
      </div>
      <label className="flex gap-2 text-sm">
        <input
          type="checkbox"
          required
          checked={reviewed}
          onChange={(e) => setReviewed(e.target.checked)}
        />
        I’ve reviewed the report settings, dates and recipients.
      </label>
      {!w.reportDesignReady && <p role="status">Choose an available report design above before scheduling.</p>}
      {error && (
        <p role="alert" className="text-dash-error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          className="nre-report-action-primary"
          disabled={
            busy || !reviewed || !supported || !configurationReady || w.dataSourceMode !== "api"
          }
        >
          {busy ? "Saving schedule…" : "Automate now"}
        </button>
        {afterGeneration && (
          <button
            type="button"
            className="nre-report-action-secondary"
            onClick={() => setOpen(false)}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
