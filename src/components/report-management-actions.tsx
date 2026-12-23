"use client";
import { useState } from "react";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
export function ReportManagementActions({
  clientId,
  reportId,
}: {
  clientId: string;
  reportId: string;
}) {
  const [mode, setMode] = useState<"rename" | "delete" | null>(null),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save() {
    if (busy || !mode || (mode === "rename" && !name.trim())) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetchWithTimeout(
        `/api/clients/${encodeURIComponent(clientId)}/reports/${encodeURIComponent(reportId)}`,
        {
          method: mode === "delete" ? "DELETE" : "PATCH",
          ...(mode === "rename"
            ? {
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ displayName: name.trim() }),
              }
            : {}),
        },
      );
      if (!response.ok)
        throw Error("The report could not be updated. Please try again.");
      window.location.reload();
    } catch (e) {
      setError(requestErrorMessage(e, "Could not confirm the update. Reload to check the report before retrying."));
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
          ) : (
            <p className="text-sm">
              Delete this report? This cannot be undone.
            </p>
          )}
          <button type="submit" disabled={busy}>
            {mode === "rename" ? "Save name" : "Confirm delete"}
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
