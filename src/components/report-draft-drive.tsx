"use client";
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
  const [folder, setFolder] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-sm">
        Add Google Slides (optional)
      </summary>
      <label className="mt-3 block text-sm">
        Google Drive folder link
        <input
          className="mt-1 min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-3"
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
        />
      </label>
      <button
        type="button"
        disabled={busy}
        className="nre-report-action-secondary mt-3"
        onClick={async () => {
          const folderId = extractDriveFolderIdFromLink(folder);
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
                body: JSON.stringify({ folderId }),
              },
              180_000,
            );
            const data = await response.json();
            if (!response.ok)
              throw Error(
                data.message ?? data.error ?? "Could not save to Drive.",
              );
            setMessage("Saved to Drive. Nothing has been sent.");
            await onSaved();
          } catch (error) {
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
      {message && (
        <p role="status" className="mt-2 text-sm">
          {message}
        </p>
      )}
    </details>
  );
}
