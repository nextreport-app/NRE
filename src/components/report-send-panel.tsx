"use client";
import { REPORT_COPY_MANAGEMENT_ENABLED } from "@/lib/report-archives/features";
import { PreserveReportAction } from "./report-archive-actions";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
type Settings = {
  to: string[];
  cc: string[];
  bcc: string[];
  subject?: string;
  message: string;
  attachPptx: boolean;
  routineId?: string;
  requestId?: string;
  expectedDigest?: string;
};
type Preview = {
  clientId?: string;
  deliveryDefaults?: { message: string; attachPptx: boolean; source: string };
  routines?: { id: string; name: string }[];
  digest: string;
  recipients: { to: string[]; cc: string[]; bcc: string[] };
  replyTo: string;
  verified: boolean;
  clientName: string;
  subject: string;
  defaultMessage?: string;
  hasAttachment: boolean;
  needsAttachmentCheck?: boolean;
  acceptedCount: number;
  pending: null | { status: string; requestId: string; settings: Settings };
};
const field =
  "mt-1 min-h-11 w-full rounded border border-dash-border bg-dash-bg px-3 py-2 text-sm text-dash-ink disabled:opacity-60";
const button =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-dash-border px-3 py-2 text-sm font-semibold disabled:opacity-50";
const primaryButton = "nre-report-action-primary nre-report-email-primary disabled:opacity-50";
const addresses = (text: string) =>
  text
    .split(/[;,\n]/)
    .map((v) => v.trim())
    .filter(Boolean);
export function ReportSendPanel({ reportId }: { reportId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false),
    [preview, setPreview] = useState<Preview | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [to, setTo] = useState(""),
    [cc, setCc] = useState(""),
    [bcc, setBcc] = useState(""),
    [subject, setSubject] = useState(""),
    [message, setMessage] = useState(""),
    [attach, setAttach] = useState(true),
    [routineId, setRoutineId] = useState(""),
    [reviewed, setReviewed] = useState(false),
    [intent, setIntent] = useState<Settings | null>(null);
  async function load() {
    setOpen(true);
    setPreview(null);
    setBusy(true);
    setError("");
    setNotice("");
    setReviewed(false);
    try {
      const response = await fetchWithTimeout(
        `/api/reports/${encodeURIComponent(reportId)}/send-email`,
        { cache: "no-store" },
      );
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error ?? "Could not load email settings.");
      const p = data as Preview;
      setPreview(p);
      const saved = p.pending?.settings;
      setTo((saved?.to ?? p.recipients.to).join(", "));
      setCc((saved?.cc ?? p.recipients.cc).join(", "));
      setBcc((saved?.bcc ?? p.recipients.bcc).join(", "));
      setSubject(saved?.subject ?? p.subject);
      setMessage(saved?.message ?? (p.deliveryDefaults?.message || p.defaultMessage || ""));
      setAttach(
        saved?.attachPptx ??
          (!p.needsAttachmentCheck && p.hasAttachment && (p.deliveryDefaults?.attachPptx ?? true)),
      );
      setRoutineId(saved?.routineId ?? "");
      setIntent(saved ?? null);
    } catch (e) {
      setError(
        requestErrorMessage(e, "Could not load email settings. Check your connection and retry."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    if (!preview || !reviewed || busy || !addresses(to).length) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const body = intent ?? {
        to: addresses(to),
        cc: addresses(cc),
        bcc: addresses(bcc),
        subject,
        message,
        attachPptx: attach,
        ...(routineId ? { routineId } : {}),
        expectedDigest: preview.digest,
        ...(preview.needsAttachmentCheck && attach ? { reviewedLegacyFile: true } : {}),
        requestId:
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : (() => {
                const bytes = crypto.getRandomValues(new Uint8Array(16));
                bytes[6] = (bytes[6] & 15) | 64;
                bytes[8] = (bytes[8] & 63) | 128;
                const h = Array.from(bytes, (b) =>
                  b.toString(16).padStart(2, "0"),
                ).join("");
                return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
              })(),
      };
      setIntent(body);
      const response = await fetchWithTimeout(
        `/api/reports/${encodeURIComponent(reportId)}/send-email`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw Error(result.error ?? "Could not submit this email.");
      if (result.accepted) {
        setNotice("");
        setOpen(false);
        setIntent(null);
        router.refresh();
      } else {
        setNotice(
          result.error ??
            "Email queued. You can leave this page; retrying continues this same send.",
        );
      }
    } catch (e) {
      setError(
        e instanceof TypeError || (e instanceof Error && e.name === "TimeoutError")
          ? "Sending could not be confirmed. Retry this send to check or continue the same email."
          : requestErrorMessage(e, "Could not submit this email."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function cancel() {
    if (!preview?.pending) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetchWithTimeout(
        `/api/reports/${encodeURIComponent(reportId)}/send-email`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestId: preview.pending.requestId }),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error ?? "Could not cancel the queued email.");
      await load();
    } catch (e) {
      setError(requestErrorMessage(e, "Could not confirm cancellation. Reload send status before trying again."));
    } finally {
      setBusy(false);
    }
  }
  const frozen = !!intent || busy;
  return (
    <section
      className="nre-report-email-panel w-full rounded-lg border border-dash-border bg-dash-card p-4"
      aria-label="Report email"
    >
      {!open ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Send to client</h2>
            <p className="mt-1 text-sm text-dash-ink-secondary">
              Review recipients and the message before sending. You can attach a PowerPoint copy.
            </p>
          </div>
          <button
            type="button"
            className={primaryButton}
            onClick={() => void load()}
          >
            Review &amp; send
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="min-w-0 font-semibold [overflow-wrap:anywhere]">
              Review &amp; send{preview ? ` · ${preview.clientName}` : ""}
            </h2>
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Close
            </button>
          </div>
          {busy && !preview && <p role="status">Loading email settings…</p>}
          {preview && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <p className="text-sm text-dash-ink-secondary">
                Replies to{" "}
                <strong className="break-all">{preview.replyTo}</strong>. Up to
                5 recipients, separated by commas.
              </p>
              {(!!preview.routines?.length || !!routineId) && (
                <label className="block text-sm font-medium">
                  Complete report task
                  <select
                    className={field}
                    disabled={frozen}
                    value={routineId}
                    onChange={(e) => {
                      setRoutineId(e.target.value);
                      setReviewed(false);
                    }}
                  >
                    <option value="">
                      Main task (matching report)
                    </option>
                    {routineId &&
                      !preview.routines?.some((r) => r.id === routineId) && (
                        <option value={routineId}>
                          Previously selected task (changed or paused)
                        </option>
                      )}
                    {(preview.routines ?? []).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <span className="mt-1 block text-xs font-normal text-dash-ink-secondary">
                    Sending completes this task. Other tasks keep their due dates.
                  </span>
                </label>
              )}
              {!preview.verified && (
                <p role="alert" className="text-sm text-dash-error">
                  Verify your account email in{" "}
                  <Link className="underline" href="/account">
                    Account settings
                  </Link>{" "}
                  before sending.
                </p>
              )}
              {preview.hasAttachment && (
                <p className="text-sm text-dash-ink-secondary">
                  Review the saved{" "}
                  <a
                    className="underline"
                    href={`/api/reports/${encodeURIComponent(reportId)}/download`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    PowerPoint
                  </a>{" "}
                  before sending. {preview.needsAttachmentCheck ? "This older file may differ from the browser report. Leave it unchecked for a link-only email." : "Downloaded files and earlier Drive copies stay unchanged."}
                </p>
              )}
              {preview.acceptedCount > 0 && (
                <p className="text-sm text-dash-ink-secondary">
                  This report has already been emailed {preview.acceptedCount}{" "}
                  {preview.acceptedCount === 1 ? "time" : "times"}. Sending
                  again creates another email.
                </p>
              )}
              {REPORT_COPY_MANAGEMENT_ENABLED && !intent && (
                <PreserveReportAction
                  key={preview.digest}
                  reportId={reportId}
                  digest={preview.digest}
                />
              )}
              {intent && (
                <div className="space-y-2">
                  <p className="text-sm text-dash-ink-secondary">
                    This queued email keeps its saved settings.
                  </p>
                  <button
                    type="button"
                    className={button}
                    disabled={busy}
                    onClick={() => void load()}
                  >
                    Reload send status
                  </button>
                  {preview.pending?.status === "PENDING" && (
                    <button
                      type="button"
                      className={`${button} ml-2`}
                      disabled={busy}
                      onClick={() => void cancel()}
                    >
                      Cancel queued email
                    </button>
                  )}
                </div>
              )}
              {preview.pending?.status === "REVIEW" && (
                <p role="alert" className="text-sm text-dash-error">
                  Delivery needs verification. Contact support before preparing
                  another email.
                </p>
              )}
              {preview.clientId && (
                <div className="space-y-1 text-xs text-dash-ink-secondary">
                  <Link
                    href={`/clients/${encodeURIComponent(preview.clientId)}#report-delivery`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center underline"
                  >
                    Recipient defaults ↗
                  </Link>
                </div>
              )}
              <label className="block text-sm font-medium">
                To
                <input
                  type="text"
                  required
                  inputMode="email"
                  autoComplete="off"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setReviewed(false);
                  }}
                  disabled={frozen}
                  className={field}
                />
              </label>
              <details open={!!cc || !!bcc || undefined} className="nre-email-copy-fields">
                <summary className="cursor-pointer text-sm font-medium">CC / BCC · optional</summary>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  CC
                  <input
                    value={cc}
                    onChange={(e) => {
                      setCc(e.target.value);
                      setReviewed(false);
                    }}
                    disabled={frozen}
                    className={field}
                  />
                </label>
                <label className="block text-sm">
                  BCC · hidden from other recipients
                  <input
                    value={bcc}
                    onChange={(e) => {
                      setBcc(e.target.value);
                      setReviewed(false);
                    }}
                    disabled={frozen}
                    className={field}
                  />
                </label>
                </div>
              </details>
              <label className="block text-sm font-medium">
                Subject
                <input
                  required
                  maxLength={160}
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    setReviewed(false);
                  }}
                  disabled={frozen}
                  className={field}
                />
              </label>
              <label className="block text-sm font-medium">
                Message to client · editable
                <textarea
                  maxLength={2000}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    setReviewed(false);
                  }}
                  disabled={frozen}
                  rows={10}
                  className={`${field} min-h-56 leading-relaxed`}
                />
              </label>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  className="h-5 w-5 shrink-0"
                  type="checkbox"
                  checked={attach}
                  onChange={(e) => {
                    setAttach(e.target.checked);
                    setReviewed(false);
                  }}
                  disabled={frozen || !preview.hasAttachment}
                />
                {preview.hasAttachment ? "Attach PowerPoint · a separate link to this reviewed version is included" : "PowerPoint unavailable · browser link included"}
              </label>
              <label className="flex min-h-11 items-center gap-3 rounded-lg border border-dash-border bg-dash-bg p-3 text-sm font-medium">
                <input
                  className="h-5 w-5 shrink-0"
                  type="checkbox"
                  checked={reviewed}
                  onChange={(e) => setReviewed(e.target.checked)}
                />
                {preview.needsAttachmentCheck && attach ? "I checked the older PowerPoint against the browser report and reviewed the recipients." : "I reviewed this report and checked the recipients."}
              </label>
              <button
                className={primaryButton}
                disabled={
                  busy ||
                  !reviewed ||
                  !addresses(to).length ||
                  !preview.verified ||
                  preview.pending?.status === "REVIEW" ||
                  preview.acceptedCount >= 10
                }
              >
                {busy
                  ? "Submitting…"
                  : intent
                    ? "Retry this send"
                    : preview.acceptedCount > 0
                      ? "Send report again"
                      : "Send report"}
              </button>
            </form>
          )}
          {!preview && !busy && (
            <button
              type="button"
              className={button}
              onClick={() => void load()}
            >
              Reload settings
            </button>
          )}
        </div>
      )}
      {open && error && (
        <button
          type="button"
          className={`${button} mt-3`}
          disabled={busy}
          onClick={() => void load()}
        >
          Reload email settings
        </button>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-dash-error dark:text-red-300">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm text-dash-ink-secondary">
          {notice}
        </p>
      )}
    </section>
  );
}
