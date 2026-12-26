"use client";
import Image from "next/image";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";

import { useEffect, useMemo, useRef, useState } from "react";
import { clientLocaleDefaults } from "@/lib/client-locale-defaults";
import { CLIENT_MONTHLY_BUDGET_HASH } from "@/lib/nre/client-settings-navigation";
import { useRouter } from "next/navigation";
import {
  CURRENCIES,
  SELECTABLE_CURRENCIES,
  SELECTABLE_TEMPLATES,
  TEMPLATES,
  TEMPLATE_LABELS,
  TIMEZONE_GROUPS,
} from "@/lib/validators/client";
import { CURRENCY_SYMBOLS } from "@/lib/nre/format";
import { useToast } from "@/components/toast";
import { clientLogoPreview, CLIENT_LOGO_TYPES } from "./client-logo-preview";

export type ClientFormValues = {
  accountName: string;
  currency: (typeof CURRENCIES)[number];
  timezone: string;
  monthlyBudget: string;
  template: (typeof TEMPLATES)[number];
  notes: string;
};

const CURRENCY_SYMBOL = CURRENCY_SYMBOLS;

const NOTES_MAX_LENGTH = 1000;

function defaultFormValues(initial?: Partial<ClientFormValues>): ClientFormValues {
  return {
    accountName: initial?.accountName ?? "",
    currency: initial?.currency ?? "INR",
    timezone: initial?.timezone ?? "Asia/Kolkata",
    monthlyBudget: initial?.monthlyBudget ?? "",
    template: initial?.template ?? "DARK",
    notes: initial?.notes ?? "",
  };
}

function normalizeBudgetField(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const n = Number(trimmed);
  if (Number.isNaN(n) || n <= 0) return "";
  return String(n);
}

function formSnapshot(v: ClientFormValues): ClientFormValues {
  return { ...v, monthlyBudget: normalizeBudgetField(v.monthlyBudget) };
}

export function ClientForm({
  clientId,
  detectedCountry,
  initial,
  hasLogo = false,
  submitLabel,
  savedMessage,
  submitFullWidth = false,
  inline = false,
  showTemplatePicker=true,
  showBudgetField=true,
  createTask = "report",
}: {
  clientId?: string;
  detectedCountry?: string;
  createTask?: "report" | "search-console";
  showTemplatePicker?:boolean;
  showBudgetField?:boolean;
  initial?: Partial<ClientFormValues>;
  /** Whether this client already has a logo uploaded — drives the initial preview/remove-button state on edit. Irrelevant on create (no clientId yet). */
  hasLogo?: boolean;
  /** Overrides the submit button's default text ("Save changes" / "Create client"). */
  submitLabel?: string;
  /** Overrides the default toast text shown on a successful save. */
  savedMessage?: string;
  /** Stretches the submit button to the card's full width (client detail page's Client Settings card) instead of the default inline-sized button (create-client page). */
  submitFullWidth?: boolean;
  /**
   * True when this form is embedded directly on the page it edits (the
   * client detail page's Client Settings section) rather than a standalone
   * create/edit page — a plain boolean rather than an onSaved callback
   * since this component is rendered from an async Server Component, which
   * can't pass a function prop across the boundary. Skips the post-save
   * navigation to /clients/[id] (there's nowhere to go, it's already
   * there) and refreshes the current route's server data in place instead.
   */
  inline?: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [goal,setGoal]=useState<"report"|"search-console"|"ga4"|"social">(createTask);
  const [baseline, setBaseline] = useState(() => formSnapshot(defaultFormValues(initial)));
  const [values, setValues] = useState<ClientFormValues>(() => defaultFormValues(initial));
  const [createdClientId, setCreatedClientId] = useState<string | null>(null);
  const creationRequestId = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const appliedLocation = useRef(false);
  useEffect(() => {
    if (clientId || !detectedCountry || appliedLocation.current) return;
    appliedLocation.current = true;
    const detected = clientLocaleDefaults(detectedCountry, Intl.DateTimeFormat().resolvedOptions().timeZone);
    setValues(current => current.timezone === initial?.timezone ? { ...current, timezone: detected.timezone } : current);
    setBaseline(current => ({ ...current, timezone: detected.timezone }));
  }, [clientId, detectedCountry, initial?.timezone]);

  useEffect(() => {
    if (!inline || typeof window === "undefined") return;
    if (window.location.hash.replace(/^#/, "") !== CLIENT_MONTHLY_BUDGET_HASH) return;
    document.getElementById(CLIENT_MONTHLY_BUDGET_HASH)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [inline]);

  // Read-only card by default whenever there's already saved content to
  // show at a glance (returning to an existing client's page); a blank
  // client (nothing to show yet, or a brand-new client being created) opens
  // straight into the editable textarea instead of an empty "no notes" card.
  const [notesEditing, setNotesEditing] = useState(!initial?.notes);

  // Logo: staged separately from the JSON client fields above and uploaded
  // via a second request after the client is saved (see handleSubmit) —
  // POST /api/clients doesn't have a client id to attach a logo to until
  // the client itself has been created.
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const [checkingLogo, setCheckingLogo] = useState(false);
  useEffect(() => {
    if (logoPreviewUrl) return () => URL.revokeObjectURL(logoPreviewUrl);
  }, [logoPreviewUrl]);

  // A newly-selected file's local preview takes priority; otherwise, on
  // edit, fall back to the already-saved logo (via the proxy route — Blob
  // storage here is private, see /api/clients/[id]/logo's GET handler).
  // Neither present (new client, no file chosen yet) — no preview at all.
  const logoPreviewSrc = logoPreviewUrl ?? (hasLogo && !removeLogo && clientId ? `/api/clients/${clientId}/logo` : null);

  const saveMutedUntilDirty = inline && !!clientId;
  const isDirty = useMemo(() => {
    if (!saveMutedUntilDirty) return true;
    if (logoFile !== null || removeLogo) return true;
    return JSON.stringify(formSnapshot(values)) !== JSON.stringify(baseline);
  }, [saveMutedUntilDirty, values, baseline, logoFile, removeLogo]);

  function set<K extends keyof ClientFormValues>(key: K, value: ClientFormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setLogoError(null);
    setCheckingLogo(true);
    try {
      const url = await clientLogoPreview(file);
      if (logoInput.current !== input) {
        URL.revokeObjectURL(url);
        return;
      }
      setLogoPreviewUrl(url);
      setLogoFile(file);
      setRemoveLogo(false);
    } catch (error) {
      input.value = "";
      setLogoFile(null);
      setLogoPreviewUrl(null);
      setLogoError(error instanceof Error ? error.message : "Choose a different logo.");
    } finally {
      setCheckingLogo(false);
    }
  }

  function handleRemoveLogo() {
    if (logoInput.current) logoInput.current.value = "";
    setLogoError(null);
    setLogoFile(null);
    setLogoPreviewUrl(null);
    setRemoveLogo(hasLogo);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (checkingLogo || loading) return;
    setError(null);
    setLoading(true);

    try {
    const effectiveClientId = clientId ?? createdClientId;
    const url = effectiveClientId ? `/api/clients/${effectiveClientId}` : "/api/clients";
    const method = effectiveClientId ? "PATCH" : "POST";

    const budgetNum = values.monthlyBudget.trim() ? Number(values.monthlyBudget) : null;
    const payload = {
      accountName: values.accountName,
      currency: values.currency,
      timezone: values.timezone,
      ...(showTemplatePicker || !effectiveClientId ? {template:values.template} : {}),
      notes: values.notes,
      ...(showBudgetField ? { monthlyBudget: budgetNum != null && !Number.isNaN(budgetNum) && budgetNum > 0 ? budgetNum : null } : {}),
    };

    if (!effectiveClientId) creationRequestId.current ??= crypto.randomUUID();
    const res = await fetchWithTimeout(url, {
      method,
      headers: { "Content-Type": "application/json", ...(!effectiveClientId ? { "Idempotency-Key": creationRequestId.current! } : {}) },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      setLoading(false);
      const message = data.error || "Something went wrong.";
      setError(message);
      showToast(message, "error");
      return;
    }

    const savedClientId: string = data.client.id;
    if (!clientId) setCreatedClientId(savedClientId);

    // A prior create may have committed before its response was lost. Reuse
    // that client, then apply any edits made while the user was retrying.
    if (data.reused) {
      const updated = await fetchWithTimeout(`/api/clients/${savedClientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!updated.ok) {
        const result = await updated.json().catch(() => ({}));
        throw Error(result.error ?? "Could not update the recovered client.");
      }
    }

    if (logoFile) {
      const logoFormData = new FormData();
      logoFormData.append("logo", logoFile);
      const logoRes = await fetchWithTimeout(`/api/clients/${savedClientId}/logo`, { method: "POST", body: logoFormData });
      if (!logoRes.ok) {
        const logoData = await logoRes.json().catch(() => ({}));
        setLoading(false);
        const message = logoData.error || "Client saved, but the logo upload failed.";
        setError(message);
        showToast(message, "error");
        return;
      }
    } else if (removeLogo) {
      const removal = await fetchWithTimeout(`/api/clients/${savedClientId}/logo`, { method: "DELETE" });
      if (!removal.ok) { const message = "Settings saved, but the logo could not be removed. Please retry."; setError(message); showToast(message, "error"); return; }
    }

    setLoading(false);
    showToast(savedMessage ?? (clientId ? "Client updated." : "Client created."));
    if (values.notes) setNotesEditing(false);
    setBaseline(formSnapshot(values));
    if (logoInput.current) logoInput.current.value = "";
    setLogoFile(null);
    setRemoveLogo(false);

    if (inline) {
      router.refresh();
      return;
    }
    router.push(clientId ? `/clients/${savedClientId}` : goal === "search-console" ? `/clients/${savedClientId}#search-console` : goal==="ga4" ? `/clients/${savedClientId}#website-analytics` : goal==="social" ? "/performance/social" : `/clients/${savedClientId}/reports/new`);
    router.refresh();
    } catch (error) {
      const message = requestErrorMessage(error, "Could not save your client. Check your connection and retry; a client already created in this form will be reused.");
      setError(message); showToast(message, "error");
    } finally { setLoading(false); }
  }

  return (
    <form onSubmit={handleSubmit} className="nre-client-form space-y-5">
      {!clientId && createTask==="report" && <label className="block text-sm font-medium">What do you want to do first?
        <select value={goal} disabled={loading} onChange={e=>setGoal(e.target.value as typeof goal)} className="mt-2 block min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-3 text-base">
          <option value="report">Create a Meta Ads report</option>
          <option value="ga4">Connect a GA4 property</option>
          <option value="search-console">Choose a Search Console site</option>
          <option value="social">Explore Social Stats</option>
        </select>
        {goal==="social" && <span className="mt-2 block text-xs text-dash-ink-secondary">Social Stats opens at account level. No Page is linked to this client automatically.</span>}
      </label>}
      <div className={!clientId ? "nre-new-client-basics space-y-4 rounded-xl border border-dash-border bg-dash-card p-5" : "space-y-5"}>
      {!clientId && <h2 className="text-lg font-semibold text-dash-ink">Client details</h2>}
      <div>
        <label htmlFor="client-account-name" className="mb-1 block text-sm text-dash-ink-secondary">Account name</label>
        <input
          required
          id="client-account-name" value={values.accountName}
          onChange={(e) => set("accountName", e.target.value)}
          placeholder="e.g. Express Text"
          className="w-full rounded-md border border-dash-border bg-dash-card px-3 py-2 text-sm text-dash-ink outline-none focus:border-dash-accent"
        />
      </div>

      <p className="text-xs text-dash-ink-secondary">{goal !== "report" ? "Use a name that identifies this client or website." : "Use the client’s name as it should appear on the report cover."}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="client-currency" className="mb-1 block text-sm text-dash-ink-secondary">Currency</label>
          <select
            id="client-currency" value={values.currency}
            onChange={(e) => set("currency", e.target.value as ClientFormValues["currency"])}
            className="w-full rounded-md border border-dash-border bg-dash-card px-3 py-2 text-sm text-dash-ink outline-none focus:border-dash-accent"
          >
            {SELECTABLE_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {CURRENCY_SYMBOL[c]} {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="client-timezone" className="mb-1 block text-sm text-dash-ink-secondary">Timezone</label>
          <select
            id="client-timezone" value={values.timezone}
            onChange={(e) => set("timezone", e.target.value)}
            className="w-full rounded-md border border-dash-border bg-dash-card px-3 py-2 text-sm text-dash-ink outline-none focus:border-dash-accent"
          >
            {!TIMEZONE_GROUPS.some(group => group.zones.some(zone => zone.value === values.timezone)) && <option value={values.timezone}>{values.timezone}</option>}
            {TIMEZONE_GROUPS.map((group) => (
              <optgroup key={group.region} label={`${group.flag} ${group.region}`}>
                {group.zones.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      </div>

      <p className="text-[12px] leading-relaxed text-dash-ink-secondary">{goal === "ga4" ? "Match the website’s reporting currency and time zone. GA4 uses the property’s time zone." : goal === "social" ? "These defaults apply to the client workspace." : goal === "search-console" ? "Currency and timezone are workspace defaults. Search Console reporting uses Pacific dates." : "Match the currency and timezone used in the ad account. These control report formatting and date windows."}</p>
      </div>
      <details open={!!clientId} className="group/client-options rounded-lg border border-dash-border">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-dash-ink [&::-webkit-details-marker]:hidden">{showBudgetField ? "Branding, budget & notes" : "Branding & notes"} <span className="text-xs text-dash-ink-secondary">Optional ▾</span></summary>
        <div className="space-y-5 border-t border-dash-border p-4">
      {showBudgetField && goal==="report" && <div id={CLIENT_MONTHLY_BUDGET_HASH} className="scroll-mt-24">
        <label htmlFor="client-monthly-budget-input" className="mb-1 block text-sm text-dash-ink-secondary">Approved monthly ad spend — excluding tax</label>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-dash-ink-secondary">
            {CURRENCY_SYMBOL[values.currency]}
          </span>
          <input
            type="number"
            min={0}
            step="any"
            id="client-monthly-budget-input" value={values.monthlyBudget}
            onChange={(e) => set("monthlyBudget", e.target.value)}
            placeholder="e.g. 50000"
            className="w-full rounded-md border border-dash-border bg-dash-card py-2 pl-8 pr-3 text-sm text-dash-ink outline-none focus:border-dash-accent"
          />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-dash-ink-muted">
          This is the approved monthly Meta ad-spend limit, excluding tax and agency fees. You can also show it on the report cover. Update it when
          budgets change mid-month.
        </p>
      </div>}

      {showTemplatePicker && goal==="report" ? (
      <div>
        <label htmlFor="client-template" className="mb-1 block text-sm text-dash-ink-secondary">Report template</label>
        <select
          id="client-template" value={values.template}
          onChange={(e) => set("template", e.target.value as ClientFormValues["template"])}
          className="w-full rounded-md border border-dash-border bg-dash-card px-3 py-2 text-sm text-dash-ink outline-none focus:border-dash-accent"
        >
          {SELECTABLE_TEMPLATES.map((t) => (
            <option key={t} value={t}>
              {TEMPLATE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      ) : null}

      <div>
        <label htmlFor="client-logo-upload" className="mb-1 block text-sm text-dash-ink-secondary">Client logo — optional</label>
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <input
            id="client-logo-upload" type="file"
            ref={logoInput}
            accept={CLIENT_LOGO_TYPES.join(",")}
            disabled={loading || checkingLogo}
            aria-invalid={!!logoError}
            aria-describedby={logoError ? "client-logo-error" : undefined}
            onChange={handleLogoChange}
            className="w-full min-w-0 max-w-full text-sm text-dash-ink-secondary sm:flex-1 file:mr-3 file:rounded-md file:border-0 file:bg-dash-border file:px-3 file:py-2 file:text-sm file:text-dash-ink hover:file:bg-dash-card"
          />
          {((hasLogo && !removeLogo) || logoFile) && (
            <button
              type="button"
              disabled={loading || checkingLogo}
              onClick={handleRemoveLogo}
              className="rounded-md border border-dash-border px-3 py-2 text-sm text-dash-ink-secondary hover:bg-dash-border"
            >
              Remove
            </button>
          )}
        </div>
        {logoPreviewSrc && (
          <Image
            src={logoPreviewSrc}
            alt="Logo preview"
            width={120}
            height={60}
            unoptimized
            className="mt-2 h-[60px] w-[120px] rounded border border-dash-border bg-dash-bg object-contain"
          />
        )}
        {checkingLogo && <p role="status" className="mt-1 text-sm">Checking logo…</p>}
        {logoError && <p role="alert" id="client-logo-error" className="mt-1 text-sm text-dash-error">{logoError}</p>}
        <p className="mt-1 text-[13px] text-dash-ink-secondary">
          Recommended: 720 × 360 px (2:1). PNG or SVG with a transparent background, up to 2MB.
        </p>
      </div>

      <div>
        <label htmlFor="client-notes" className="mb-1 block text-sm text-dash-ink-secondary">Client Notes</label>
        {notesEditing ? (
          <>
            <textarea id="client-notes"
              rows={4}
              maxLength={NOTES_MAX_LENGTH}
              value={values.notes}
              onChange={(e) => set("notes", e.target.value.slice(0, NOTES_MAX_LENGTH))}
              placeholder="Add notes about this client — industry, key contacts, reporting preferences, special requirements..."
              className="w-full resize-y rounded-md border border-dash-border bg-dash-card px-3 py-2 text-sm text-dash-ink outline-none focus:border-dash-accent"
            />
            <div className="mt-1 flex items-center justify-between">
              <span className="text-[12px] text-dash-ink-secondary">
                {values.notes.length}/{NOTES_MAX_LENGTH}
              </span>
              {values.notes && (
                <button
                  type="button"
                  onClick={() => setNotesEditing(false)}
                  className="text-[12px] font-medium text-dash-accent hover:underline"
                >
                  Done
                </button>
              )}
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setNotesEditing(true)}
            className="block w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-left text-sm hover:border-dash-accent"
          >
            {values.notes ? (
              <span className="whitespace-pre-wrap text-dash-ink">{values.notes}</span>
            ) : (
              <span className="italic text-dash-ink-secondary">No notes added yet — click to add.</span>
            )}
          </button>
        )}
      </div>

        </div>
      </details>
      {error && <p className="text-sm text-dash-error">{error}</p>}

      {saveMutedUntilDirty && !isDirty && !loading ? (
        <p className="text-[13px] text-dash-ink-secondary">Change a field above to enable Save.</p>
      ) : null}

      <button
        type="submit"
        disabled={loading || checkingLogo || (saveMutedUntilDirty && !isDirty)}
        className={
          saveMutedUntilDirty
            ? `rounded-md px-5 py-2.5 text-[14px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${submitFullWidth ? "w-full" : ""} ${
                isDirty
                  ? "border border-dash-accent bg-dash-accent/15 text-dash-ink hover:bg-dash-accent/25"
                  : "border border-dash-border bg-dash-card text-dash-ink-secondary"
              }`
            : `rounded-md bg-dash-accent px-5 py-2.5 text-[14px] font-semibold text-dash-ink hover:bg-dash-accent-hover disabled:opacity-60 ${submitFullWidth ? "w-full" : ""}`
        }
      >
        {loading ? "Saving…" : submitLabel ?? (clientId ? "Save changes" : goal==="ga4" ? "Create client & choose property" : goal==="search-console" ? "Create client & choose site" : goal==="social" ? "Create client & open Social Stats" : createdClientId ? "Continue to report" : "Create client & start report")}
      </button>
    </form>
  );
}
