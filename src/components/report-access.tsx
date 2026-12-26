"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import { copyReportLink, useReportLinkStatus } from "./report-link-copy";

type Access = {
  pending: boolean;
  shareToken: string | null;
  copies: {outcomes?:{label:string;state:string;at:string}[];id: string; sentAt: string | null; availableAt: string; sendCount: number; expiresAt: string; revokedAt: string | null}[];
};
type Change = "reset" | "disable" | "disableAll" | {id: string};
const button = "inline-flex min-h-11 items-center justify-center rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm font-semibold text-dash-accent disabled:opacity-50";
const stamp = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export function ReportAccess({reportId, onChange}: {reportId: string; onChange?: (token: string | null) => void}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="nre-report-action-secondary" onClick={() => setOpen(true)}>Manage access</button>
    {open && <AccessDialog reportId={reportId} onChange={onChange} close={() => setOpen(false)} />}
  </>;
}
function AccessDialog({reportId, onChange, close}: {reportId: string; onChange?: (token: string | null) => void; close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [action, setAction] = useState<Change | null>(null);
  const [notice, setNotice] = useState("");
  const status = useReportLinkStatus(reportId);
  const router = useRouter();
  const path = "/api/reports/" + encodeURIComponent(reportId) + "/share-link";
  async function refresh(change?: Change) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    setAction(null);
    try {
      if (change) {
        const saved = typeof change === "object";
        const res = await fetchWithTimeout(saved ? "/api/report-archives/" + encodeURIComponent(change.id) : path, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(saved ? { shared: false } : { action: change }),
        });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error || "Could not change access.");
        if (!saved) onChange?.(result.shareToken);
        setNotice(change === "reset" ? "Browser link enabled." : "Access updated.");
        router.refresh();
      }
      const response = await fetchWithTimeout(path, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.copies)) throw new Error(data.error || "Could not load access.");
      setAccess(data);
      if (change === "reset" && data.pending)
        setNotice("Approve the updated draft to activate the browser link.");
      onChange?.(data.shareToken);
    } catch (e) {
      setAccess(null);
      setError(requestErrorMessage(e, "Check your connection, then reload access to confirm the current settings."));
    } finally {
      setBusy(false);
    }
  }
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    dialog.current?.showModal();
    void refresh();
    // Open once per dialog mount. Further reads follow explicit owner actions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <>
    <dialog ref={dialog} onClose={close} aria-label="Manage report access"
      className="fixed inset-0 m-auto max-h-[88dvh] w-[min(94vw,34rem)] overflow-auto rounded-2xl border border-dash-border bg-dash-card p-5 text-left text-dash-ink shadow-xl backdrop:bg-black/50">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Manage access</h2>
        <button type="button" className={button} onClick={() => dialog.current?.close()}>Close</button>
      </div>
      {busy && <p role="status">Checking access…</p>}
      {error && <div role="alert"><p>{error}</p><button type="button" className={button} onClick={() => void refresh()}>Reload access</button></div>}
      {notice && <p className="mt-2 text-sm" role="status">{notice}</p>}
      {access && !busy && (action ? <div className="mt-4 space-y-4 text-sm">
        <p>{action === "reset" ? "Anyone with the link can view and download this report, including later edits. No email will be sent." :
          action === "disableAll" ? "Disable every NextReport link for this report, including saved and emailed versions? Pending emails may be cancelled. Other reports stay unchanged." :
          action === "disable" ? "Disable the current browser link and its download? Separate saved and emailed links will still work." :
          "Disable this saved link for everyone who received it? Other versions will stay unchanged."}</p>
        <p>Downloaded files and Google Drive access stay unchanged. Changes to an approved draft may require another approval.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => setAction(null)}>Cancel</button>
          <button type="button" className={button} onClick={() => void refresh(action)}>{action === "reset" ? "Enable link" : action === "disableAll" ? "Confirm disable all" : "Disable link"}</button>
        </div>
      </div> : <div className="mt-4 space-y-4 text-sm">
        <section className="rounded-xl border border-dash-border bg-dash-bg p-4">
          <h3 className="font-bold">Current browser report</h3>
          <p className="my-2">{access.pending ? "Private draft awaiting approval" : access.shareToken ? "Anyone with the link can view and download the current report, including later edits." : "Private to you"}</p>
          <div className="flex flex-wrap gap-2">
            {access.shareToken && <button type="button" className={button} onClick={() => void copyReportLink(reportId, access.shareToken!)}>{status === "copied" ? "Link copied" : "Copy link"}</button>}
            {!access.pending && <button type="button" className={button} onClick={() => setAction(access.shareToken ? "disable" : "reset")}>{access.shareToken ? "Disable browser link" : "Create browser link"}</button>}
          </div>
          {status === "failed" && <p role="alert">Could not copy the link.</p>}
        </section>
        <section><h3 className="font-bold">Saved and emailed versions</h3>
          {!access.copies.length && <p className="mt-1">No saved versions within the retention period.</p>}
          {access.copies.map(copy => <div key={copy.id} className="mt-2 border-t border-dash-border pt-3">
            <p>{copy.sentAt ? "Last emailed" : "Saved"} {stamp(copy.sentAt ?? copy.availableAt)} · {copy.revokedAt ? "Disabled" : "Link active"}</p>
            {copy.outcomes?.map((outcome,index)=><p key={index} className="mt-1 break-words text-sm">
              {outcome.label} · <strong>{outcome.state}</strong> · {stamp(outcome.at)}
            </p>)}
            {copy.outcomes?.some(o=>o.state==="Accepted") && <p className="text-xs">Waiting for delivery confirmation.</p>}
            {copy.outcomes?.some(o=>["Failed","Bounced","Suppressed","Complaint"].includes(o.state)) && <p className="mt-1 text-sm font-semibold">Review the recipient and any suppression before sending again. No automatic resend.</p>}
            <p>Expires {stamp(copy.expiresAt)}{copy.sendCount > 1 ? " · Used for " + copy.sendCount + " sends" : ""}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link href={"/reports/archives/" + copy.id} target="_blank" rel="noopener noreferrer" className={button}>View saved copy</Link>
              {!copy.revokedAt && <button type="button" className={button} onClick={() => setAction({id:copy.id})}>Disable saved link</button>}
            </div>
          </div>)}
        </section>
        <p>Google Drive copies have separate permissions. Files already downloaded cannot be recalled.</p>
        {(access.shareToken || access.copies.some(c => !c.revokedAt)) && <button type="button" className={button + " text-dash-error"} onClick={() => setAction("disableAll")}>Disable all NextReport links</button>}
      </div>)}
    </dialog>
  </>;
}
