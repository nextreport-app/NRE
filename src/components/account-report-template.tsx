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
    <div className="mb-6 space-y-4 border-b border-dash-border pb-6">
      <fieldset disabled={busy} className="min-w-0">
        <legend className="text-base font-semibold">Built-in designs</legend>
        <p className="mt-1 text-sm text-dash-ink-secondary">
          Choose a default for new clients. Change individual designs in Client
          settings.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {(["DARK", "LIGHT"] as const).map((template) => (
            <label
              key={template}
              className={`cursor-pointer rounded-xl border p-4 ${selection === template ? "border-dash-accent bg-dash-accent/5" : "border-dash-border bg-dash-card"}`}
            >
              <div
                aria-hidden="true"
                className="mb-3 rounded-lg border border-dash-border p-3"
                style={{
                  background: template === "DARK" ? "#0d1b2e" : "#f7f2e8",
                  color: template === "DARK" ? "#ffffff" : "#172b46",
                }}
              >
                <span className="block text-xs uppercase tracking-wide opacity-70">
                  NextReport
                </span>
                <span className="mt-2 block text-base font-semibold">
                  Performance report
                </span>
                <span
                  className="mt-3 block h-1 w-12 rounded-full"
                  style={{ background: "#f6ad55" }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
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
                  <span className="rounded-full border border-dash-border px-2 py-0.5 text-xs font-medium">
                    Recommended
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs text-dash-ink-secondary">
                {template === "DARK"
                  ? "Deep navy · our most-tested design."
                  : "Cream background · dark text."}
              </p>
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
