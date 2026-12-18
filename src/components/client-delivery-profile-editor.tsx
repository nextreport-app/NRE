"use client";
import { useId, useState } from "react";
import Link from "next/link";
const emptyDeliverySettings = {
  to: [] as string[],
  cc: [] as string[],
  bcc: [] as string[],
  message: "",
  attachPptx: true,
};
const field =
  "mt-1 min-h-10 w-full rounded border border-dash-border bg-dash-bg px-3 py-2 text-sm text-dash-ink disabled:opacity-60";
const button =
  "inline-flex min-h-10 items-center justify-center rounded border border-dash-border px-3 py-2 text-sm font-semibold disabled:opacity-50";
const addresses = (v: string) =>
  v
    .split(/[;,\n]/)
    .map((v) => v.trim())
    .filter(Boolean);
export function ClientDeliveryProfileEditor({
  clientId,
}: {
  clientId: string;
}) {
  const id = useId(),
    [open, setOpen] = useState(false),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState<string | null>(null),
    [exists, setExists] = useState(false),
    [to, setTo] = useState(""),
    [cc, setCc] = useState(""),
    [bcc, setBcc] = useState(""),
    [message, setMessage] = useState(""),
    [attach, setAttach] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const endpoint = `/api/clients/${encodeURIComponent(clientId)}/delivery-profile`;
  async function load() {
    setOpen(true);
    setBusy(true);
    setLoaded(false);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, { cache: "no-store" }),
        data = await response.json();
      if (!response.ok)
        throw Error(data.error ?? "Could not load delivery settings.");
      const p = data.profile,
        s = p?.settings ?? emptyDeliverySettings;
      setVersion(p?.version ?? null);
      setExists(!!p);
      setTo(s.to.join(", "));
      setCc(s.cc.join(", "));
      setBcc(s.bcc.join(", "));
      setMessage(s.message);
      setAttach(s.attachPptx);
      setLoaded(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load delivery settings.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!loaded || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedVersion: version,
            settings: {
              to: addresses(to),
              cc: addresses(cc),
              bcc: addresses(bcc),
              message,
              attachPptx: attach,
            },
          }),
        }),
        data = await response.json();
      if (!response.ok)
        throw Error(data.error ?? "Could not save delivery settings.");
      const p = data.profile;
      setVersion(p.version);
      setExists(true);
      setTo(p.settings.to.join(", "));
      setCc(p.settings.cc.join(", "));
      setBcc(p.settings.bcc.join(", "));
      setMessage(p.settings.message);
      setNotice(
        p.settings.to.length
          ? "Delivery settings saved for future report emails."
          : "Saved recipients cleared. New report emails will start with blank recipient fields.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not save delivery settings.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-3 min-w-0">
      <button
        type="button"
        className={button}
        disabled={busy}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => (open ? setOpen(false) : void load())}
      >
        {open ? "Close delivery settings" : "Saved recipients"}
      </button>
      <div id={id}>
        {open && (
          <section
            aria-label="Client report delivery settings"
            className="mt-3 space-y-4 rounded-lg border border-dash-border bg-dash-card p-4"
          >
            <div>
              <h3 className="font-semibold">Report email defaults</h3>
              <p className="mt-1 text-sm text-dash-ink-secondary">
                Save client recipients and a reusable message for new report
                emails. You still review each email before sending. Queued
                emails and scheduled drafts keep their approved settings.
              </p>
            </div>
            {busy && !loaded && (
              <p role="status" className="text-sm">
                Loading saved settings…
              </p>
            )}
            {loaded && (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save();
                }}
              >
                {!exists && (
                  <p className="text-xs text-dash-ink-secondary">
                    No client defaults saved yet. Report emails may currently
                    suggest recipients from recent sends or a matching
                    automation.
                  </p>
                )}
                <label className="block text-sm font-medium">
                  To
                  <input
                    className={field}
                    disabled={busy}
                    value={to}
                    onChange={(e) => {
                      setTo(e.target.value);
                      setNotice("");
                    }}
                    placeholder="client@example.com"
                    autoComplete="off"
                    maxLength={1500}
                  />
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-medium">
                    CC
                    <input
                      className={field}
                      disabled={busy}
                      value={cc}
                      onChange={(e) => {
                        setCc(e.target.value);
                        setNotice("");
                      }}
                      autoComplete="off"
                      maxLength={1500}
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    BCC · hidden from other recipients
                    <input
                      className={field}
                      disabled={busy}
                      value={bcc}
                      onChange={(e) => {
                        setBcc(e.target.value);
                        setNotice("");
                      }}
                      autoComplete="off"
                      maxLength={1500}
                    />
                  </label>
                </div>
                <p className="text-xs text-dash-ink-secondary">
                  Up to five recipients across To, CC and BCC. Separate
                  addresses with commas. Clearing all three fields stops older
                  recipient suggestions from being reused.
                </p>
                <label className="block text-sm font-medium">
                  Default message · optional
                  <textarea
                    className={field}
                    disabled={busy}
                    value={message}
                    onChange={(e) => {
                      setMessage(e.target.value);
                      setNotice("");
                    }}
                    maxLength={2000}
                    rows={4}
                  />
                  <span className="mt-1 block text-xs font-normal text-dash-ink-secondary">
                    Use a reusable note. Each email gets its own report subject
                    and dates.
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={attach}
                    onChange={(e) => {
                      setAttach(e.target.checked);
                      setNotice("");
                    }}
                  />
                  Include the PowerPoint attachment when available
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={`${button} bg-blue-600 text-[#fff]`}
                    disabled={busy}
                  >
                    {busy ? "Saving…" : "Save email defaults"}
                  </button>
                  <button
                    type="button"
                    className={button}
                    disabled={busy}
                    onClick={() => {
                      setTo("");
                      setCc("");
                      setBcc("");
                      setNotice(
                        "Recipients cleared from this form. Save email defaults to apply the change.",
                      );
                    }}
                  >
                    Clear recipient fields
                  </button>
                  <button
                    type="button"
                    className={button}
                    disabled={busy}
                    onClick={() => void load()}
                  >
                    Reload saved settings
                  </button>
                </div>
              </form>
            )}
            {error && (
              <div
                role="alert"
                className="text-sm text-red-600 dark:text-red-300"
              >
                <p>{error}</p>
                {!loaded && (
                  <button
                    className={`${button} mt-2`}
                    type="button"
                    disabled={busy}
                    onClick={() => void load()}
                  >
                    Retry loading
                  </button>
                )}
              </div>
            )}
            {notice && (
              <p role="status" className="text-sm text-dash-ink-secondary">
                {notice}
              </p>
            )}
            <p className="text-xs text-dash-ink-secondary">
              For automatic drafts, review recipients in{" "}
              <Link
                className="underline"
                href={`/clients/${encodeURIComponent(clientId)}/schedules`}
              >
                Automation settings
              </Link>
              . Saving these defaults does not send an email.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
