"use client";
import { DriveExportOptions, useDriveOptions } from "@/components/drive-export-options";
import { useState } from "react";
import { extractDriveFolderIdFromLink } from "@/lib/drive-link";
import { fetchWithTimeout } from "@/lib/browser-request";
export function ReportDraftDrive({
  reportId,
  onSaved,
}: {
  reportId: string;
  onSaved: () => Promise<void>;
}) {
  const options = useDriveOptions(reportId);
  const [folder, setFolder] = useState(""),
    [savedUrl, setSavedUrl] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-sm">
        Add Google Slides (optional)
      </summary>
      <DriveExportOptions options={options} disabled={busy} />
      {options.folder && <label className="mt-3 block text-sm">
        Google Drive folder link
        <input
          disabled={busy}
          className="mt-1 min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-3"
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
        />
      </label>}
      <button
        type="button"
        disabled={busy}
        className="nre-report-action-secondary mt-3"
        onClick={async () => {
          const folderId = options.folder ? extractDriveFolderIdFromLink(folder) : "root";
          if (!folderId) {
            setMessage("Enter a Google Drive folder link.");
            return;
          }
          setBusy(true);
          setMessage("");
          try {
            const response = await fetchWithTimeout(
              `/api/reports/${encodeURIComponent(reportId)}/save-to-drive`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ folderId, shareByLink: options.share }),
              },
              180_000,
            );
            const data = await response.json();
            if (!response.ok)
              throw Error(
                data.message ?? data.error ?? "Could not save to Drive.",
              );
            options.reset();
            setSavedUrl(data.shareByLink === true ? "" : data.url);
            setMessage(data.shareByLink === true ? "Saved with link sharing. Nothing has been sent." : "Saved without link sharing. The Slides link is excluded from the email.");
            if (data.shareByLink === true) await onSaved();
          } catch (error) {
            // A retry must keep the destination and require fresh consent for link sharing.
            options.selectShare(false);
            setMessage(
              error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError")
                ? "Saving could not be confirmed. Check the report and Drive folder before retrying."
                : error instanceof Error ? error.message : "Could not save to Drive.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Saving…" : "Save approved copy to Drive"}
      </button>
      {savedUrl && (
        <a href={savedUrl} target="_blank" rel="noopener noreferrer" className="ml-2 text-sm underline">Open saved slides</a>
      )}
      {message && (
        <p role="status" className="mt-2 text-sm">
          {message}
        </p>
      )}
    </details>
  );
}
