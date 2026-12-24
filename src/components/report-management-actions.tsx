"use client";
import { useState } from "react";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
export function ReportManagementActions({
  clientId,
  reportId,
  linkEnabled,
}: {
  clientId: string;
  reportId: string;
  // Scheduled reports use a separate approval and delivery workflow.
  linkEnabled?: boolean;
}) {
  const [mode, setMode] = useState<"rename" | "delete" | "disable" | "reset" | null>(null),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save() {
    if (busy || !mode || (mode === "rename" && !name.trim())) return;
    setBusy(true);
    setError("");
    const changingLink = mode === "disable" || mode === "reset";
    const updateError = changingLink
      ? "Could not confirm the link change. Refresh the Library to check its status."
      : "Could not confirm the update. Reload to check the report before retrying.";
    try {
      const id = encodeURIComponent(reportId);
      const response = changingLink
        ? await fetchWithTimeout(`/api/reports/${id}/share-link`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: mode }),
          })
        : await fetchWithTimeout(
            `/api/clients/${encodeURIComponent(clientId)}/reports/${id}`,
            mode === "delete" ? { method: "DELETE" } : {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ displayName: name.trim() }),
            },
          );
      if (!response.ok || response.redirected) throw Error(updateError);
      if (changingLink) {
        const result = await response.json().catch(() => null);
        if (mode === "disable" ? result?.shareToken !== null : !result?.shareToken)
          throw Error(updateError);
      }
      window.location.reload();
    } catch (e) {
      setError(changingLink ? updateError : requestErrorMessage(e, updateError));
      setBusy(false);
    }
  }
  return (
    <>
      {!mode ? (
        <>
          <button type="button" onClick={() => setMode("rename")}>
            Rename
          </button>
          {linkEnabled !== undefined && (
            <button type="button" onClick={() => setMode(linkEnabled ? "disable" : "reset")}>
              {linkEnabled ? "Disable public link" : "Create public link"}
            </button>
          )}
          <button type="button" className="text-dash-error" onClick={() => setMode("delete")}>
            Delete report
          </button>
        </>
      ) : (
        <form
          className="flex w-full flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {mode === "rename" ? (
            <label className="text-sm">
              Report name
              <input
                value={name}
                maxLength={160}
                required
                onChange={(e) => setName(e.target.value)}
                className="ml-2 min-h-11 rounded-lg border border-dash-border bg-dash-bg px-3"
              />
            </label>
          ) : mode === "disable" ? (
            <p className="text-sm">
              The current link will stop opening this report and its download.
              Files already downloaded and saved copies remain available.
            </p>
          ) : mode === "reset" ? (
            <p className="text-sm">
              Anyone with the new link can view and download this report.
              Previous links will stay disabled.
            </p>
          ) : (
            <p className="text-sm">
              Delete this report? This cannot be undone.
            </p>
          )}
          <button type="submit" disabled={busy}>
            {{ rename: "Save name", delete: "Confirm delete", disable: "Disable link", reset: "Create link" }[mode]}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode(null);
              setError("");
            }}
          >
            Cancel
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </>
  );
}
