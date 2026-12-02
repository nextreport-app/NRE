"use client";
import { useState } from "react";
type Template = "DARK" | "LIGHT";
export function AccountReportTemplate({
  initialTemplate = "DARK",
}: {
  initialTemplate?: Template;
}) {
  const [selection, setSelection] = useState<Template>(initialTemplate);
  const [saved, setSaved] = useState<Template>(initialTemplate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function save() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/account/report-template", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template: selection }),
      });
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error ?? "Could not save your default template.");
      setSaved(selection);
      setNotice(
        "Default saved for new clients. Existing client designs stay unchanged.",
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not save your default template.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mb-4 space-y-3 border-b border-dash-border pb-4">
      <fieldset disabled={busy} className="min-w-0">
        <legend className="sr-only">Built-in designs</legend>
        <p className="text-sm text-dash-ink-secondary">
          Choose the starting design for new clients. Select a template for each report in Review & generate.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(["DARK", "LIGHT"] as const).map((template) => (
            <label
              key={template}
              className={`flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-3 py-3 ${selection === template ? "border-dash-accent bg-dash-accent/5" : "border-dash-border bg-dash-card"}`}
            >
              <span
                aria-hidden="true"
                className="h-8 w-8 shrink-0 rounded-md border border-dash-border"
                style={{
                  background: template === "DARK" ? "#0d1b2e" : "#f7f2e8",
                }}
              />
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <input
                  type="radio"
                  name="account-report-template"
                  value={template}
                  checked={selection === template}
                  onChange={() => {
                    setSelection(template);
                    setNotice("");
                  }}
                />
                <span className="font-semibold">
                  {template === "DARK" ? "Dark" : "Light"}
                </span>
                {template === "DARK" && (
                  <span
                    title="Our most-tested design"
                    className="text-xs font-medium text-dash-ink-secondary"
                  >
                    Recommended
                  </span>
                )}
              </div>
            </label>
          ))}
        </div>
      </fieldset>
      <button
        type="button"
        onClick={() => void save()}
        disabled={busy || selection === saved}
        className="nre-account-primary inline-flex min-h-11 items-center justify-center rounded-lg bg-dash-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Saving…" : "Save default template"}
      </button>
      {notice && (
        <p role="status" className="text-sm text-dash-success">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-dash-error">
          {error}
        </p>
      )}
    </div>
  );
}
