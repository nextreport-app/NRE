"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
const button =
  "inline-flex min-h-10 items-center rounded border border-dash-border px-3 py-2 text-sm font-semibold disabled:opacity-50";
export function PreserveReportAction({
  reportId,
  digest,
}: {
  reportId: string;
  digest: string;
}) {
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<{ id: string; expiresAt: string } | null>(
      null,
    );
  async function preserve() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(
          `/api/reports/${encodeURIComponent(reportId)}/archive`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ expectedDigest: digest }),
          },
        ),
        d = await r.json();
      if (!r.ok) throw Error(d.error ?? "Could not preserve the report.");
      setResult(d);
      setConfirm(false);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not preserve the report.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2 border-t border-dash-border pt-4">
      {!result && !confirm && (
        <button
          type="button"
          className={button}
          onClick={() => setConfirm(true)}
        >
          Preserve a reviewed copy
        </button>
      )}
      {confirm && (
        <div className="space-y-3">
          <p className="text-sm">
            Preserve the saved browser report and PowerPoint for your account’s
            report-retention period. Browser-only edits may differ from the
            saved PowerPoint; review that file first. This does not send an
            email or complete a reporting task.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`${button} bg-blue-600 text-[#fff]`}
              disabled={busy}
              onClick={() => void preserve()}
            >
              {busy ? "Preserving…" : "Preserve this version"}
            </button>
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {result && (
        <p role="status" className="text-sm">
          <Link className="underline" href={`/reports/archives/${result.id}`}>
            View preserved copy
          </Link>{" "}
          · available until {result.expiresAt.slice(0, 10)} UTC.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
export function ArchiveSharingAction({
  id,
  shared,
  publicToken,
}: {
  id: string;
  shared: boolean;
  publicToken: string;
}) {
  const router = useRouter(),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [copied, setCopied] = useState(false);
  async function copy() {
    try {
      if (!navigator.clipboard) throw Error();
      await navigator.clipboard.writeText(
        `${window.location.origin}/r/a/${publicToken}`,
      );
      setCopied(true);
    } catch {
      setError(
        "Could not copy the link. Open the shared copy and copy its address.",
      );
    }
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/report-archives/${encodeURIComponent(id)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shared: !shared }),
        }),
        d = await r.json();
      if (!r.ok) throw Error(d.error ?? "Could not update sharing.");
      setConfirm(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update sharing.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      {shared && (
        <div className="flex flex-wrap gap-2">
          <a
            href={`/r/a/${publicToken}`}
            target="_blank"
            rel="noopener noreferrer"
            className={button}
          >
            Open shared copy ↗
          </a>
          <button type="button" className={button} onClick={() => void copy()}>
            {copied ? "Link copied ✓" : "Copy preserved link"}
          </button>
        </div>
      )}
      <button type="button" className={button} onClick={() => setConfirm(true)}>
        {shared ? "Disable shared link" : "Restore shared link"}
      </button>
      {confirm && (
        <div className="space-y-2">
          <p className="text-sm">
            {shared
              ? "Existing links to this preserved copy will stop working. You can still view and download it while signed in."
              : "Anyone with the preserved link will be able to view this copy until its expiry."}
          </p>
          <button
            type="button"
            disabled={busy}
            className={button}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : "Confirm shared-link change"}
          </button>
          <button
            type="button"
            disabled={busy}
            className={`${button} ml-2`}
            onClick={() => setConfirm(false)}
          >
            Cancel
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
