"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { LeadCampaign, LeadForm } from "@/lib/meta-leads/model";
import { validateLeadRange } from "@/lib/meta-leads/model";

const field =
  "mt-2 min-h-11 w-full min-w-0 rounded-xl border border-dash-border bg-dash-bg px-3 py-2 text-sm";
const button =
  "min-h-11 rounded-xl border border-dash-border px-4 py-2 text-sm font-semibold disabled:opacity-50";
function dates(days: number) {
  const end = new Date().toISOString().slice(0, 10);
  return {
    start: new Date(Date.parse(end) - (days - 1) * 86400000)
      .toISOString()
      .slice(0, 10),
    end,
  };
}

export function MetaLeadsPanel({
  clientId,
  accountId,
  campaign,
}: {
  clientId: string;
  accountId: string;
  campaign?: LeadCampaign;
}) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [campaigns, setCampaigns] = useState<LeadCampaign[]>([]);
  const [forms, setForms] = useState<LeadForm[]>([]);
  const [campaignId, setCampaignId] = useState(campaign?.id ?? "");
  const [formKey, setFormKey] = useState("");
  const [range, setRange] = useState(() => dates(30));
  const [preset, setPreset] = useState("30");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [permission, setPermission] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const connectionPending = useRef(false);
  const refreshAfterConnection = useEffectEvent(() => {
    void request(campaign ? "forms" : "campaigns");
  });
  useEffect(() => {
    const focus = () => {
      if (!connectionPending.current) return;
      connectionPending.current = false;
      refreshAfterConnection();
    };
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, []);
  const endpoint = `/api/clients/${encodeURIComponent(clientId)}/meta-leads`;

  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const value = await response.json();
        if (!response.ok)
          throw Error(value.error ?? "Could not check lead access.");
        if (!controller.signal.aborted) setEnabled(value.enabled);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => {
      controller.abort();
      abort.current?.abort();
    };
  }, [endpoint]);

  async function request(
    action: "campaigns" | "forms" | "export",
    selectedCampaign = campaignId,
  ) {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setBusy(action);
    setError("");
    setNotice("");
    setPermission(false);
    try {
      const form = forms.find((f) => `${f.pageId}:${f.id}` === formKey);
      if (action === "export") {
        validateLeadRange(range);
        if (!form) throw Error("Choose a form to download.");
      }
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          action,
          accountId,
          ...(action !== "campaigns" ? { campaignId: selectedCampaign } : {}),
          ...(action === "export" && form
            ? { pageId: form.pageId, formId: form.id, range }
            : {}),
        }),
      });
      if (!response.ok) {
        const value = await response.json().catch(() => ({}));
        if (!controller.signal.aborted)
          setPermission(
            [401, 403].includes(response.status) &&
              value.code !== "META_LEAD_PERMISSIONS_MISSING",
          );
        throw Error(value.error ?? "Could not load leads. Please try again.");
      }
      if (action === "export") {
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `nextreport-leads-${selectedCampaign}-${range.start}-${range.end}.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setNotice(
          `${response.headers.get("X-Lead-Count") ?? "Available"} leads downloaded. Open the CSV in Excel or Google Sheets.`,
        );
      } else {
        const value = await response.json();
        if (controller.signal.aborted) return;
        if (action === "campaigns") {
          setCampaigns(value.campaigns);
          setCampaignId("");
          setForms([]);
          setFormKey("");
          if (!value.campaigns.length)
            setNotice("No lead campaigns found in this ad account.");
        } else {
          setForms(value.forms);
          setFormKey(
            value.forms.length === 1
              ? `${value.forms[0].pageId}:${value.forms[0].id}`
              : "",
          );
          if (!value.forms.length)
            setNotice(
              "No accessible Instant Forms found. Website leads cannot be downloaded here. Check Page lead access if this campaign uses Meta forms.",
            );
        }
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : "Could not download leads.");
    } finally {
      if (!controller.signal.aborted) setBusy("");
    }
  }

  return (
    <section
      id={campaign ? `instant-form-leads-${campaign.id}` : "instant-form-leads"}
      className="nre-meta-leads mt-5 rounded-2xl border border-dash-border bg-dash-bg p-5 sm:p-6"
      aria-labelledby={
        campaign ? `meta-leads-heading-${campaign.id}` : "meta-leads-heading"
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3
            id={
              campaign
                ? `meta-leads-heading-${campaign.id}`
                : "meta-leads-heading"
            }
            className="flex items-center gap-3 text-xl font-bold"
          >
            <span aria-hidden="true" className="nre-meta-section-icon">
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
              </svg>
            </span>
            Download form leads
          </h3>
          <p className="mt-2 text-sm text-dash-ink-secondary">
            Export Meta Instant Form submissions, including contact details and
            custom answers.
          </p>
        </div>
        {enabled && (
          <button
            type="button"
            className={button}
            disabled={!!busy}
            onClick={() => void request(campaign ? "forms" : "campaigns")}
          >
            {campaign
              ? busy === "forms"
                ? "Loading forms…"
                : forms.length
                  ? "Reload forms"
                  : "Find available forms"
              : busy === "campaigns"
                ? "Loading campaigns…"
                : campaigns.length
                  ? "Reload campaigns"
                  : "Find lead campaigns"}
          </button>
        )}
      </div>
      {enabled === null && !error && (
        <p className="mt-4 text-sm">Checking lead access…</p>
      )}
      {enabled === false && (
        <p className="mt-4 rounded-xl border border-dash-border p-4 text-sm">
          Lead downloads are disabled in NextReport. The administrator must
          enable this feature after verifying Meta lead-retrieval permissions.
          Your Page access has not been checked yet.
        </p>
      )}
      {enabled && (
        <>
          {(campaign || campaigns.length > 0) && (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {!campaign && (
                <label className="min-w-0 text-sm font-semibold">
                  Campaign
                  <select
                    className={field}
                    value={campaignId}
                    disabled={!!busy}
                    onChange={(e) => {
                      const id = e.target.value;
                      setCampaignId(id);
                      setForms([]);
                      setFormKey("");
                      setNotice("");
                      setError("");
                      if (id) void request("forms", id);
                    }}
                  >
                    <option value="">Choose a lead campaign</option>
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="min-w-0 text-sm font-semibold">
                Instant Form
                <select
                  className={field}
                  value={formKey}
                  disabled={!forms.length || !!busy}
                  onChange={(e) => {
                    setFormKey(e.target.value);
                    setNotice("");
                  }}
                >
                  <option value="">
                    {busy === "forms" ? "Loading forms…" : "Choose a form"}
                  </option>
                  {forms.map((f) => (
                    <option
                      key={`${f.pageId}:${f.id}`}
                      value={`${f.pageId}:${f.id}`}
                    >
                      {f.name} · {f.pageName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Submission dates
                <select
                  className={field}
                  value={preset}
                  disabled={!!busy}
                  onChange={(e) => {
                    setPreset(e.target.value);
                    setNotice("");
                    if (e.target.value !== "custom")
                      setRange(dates(Number(e.target.value)));
                  }}
                >
                  <option value="7">Last 7 days</option>
                  <option value="30">Last 30 days</option>
                  <option value="90">Last 90 days</option>
                  <option value="custom">Custom dates</option>
                </select>
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  className={`nre-leads-primary ${button} w-full`}
                  disabled={!!busy || !formKey}
                  onClick={() => void request("export")}
                >
                  {busy === "export"
                    ? "Preparing download…"
                    : "Download leads CSV"}
                </button>
              </div>
              {preset === "custom" && (
                <>
                  <label className="text-sm font-semibold">
                    Start date (UTC)
                    <input
                      type="date"
                      className={field}
                      value={range.start}
                      min={dates(90).start}
                      max={range.end}
                      disabled={!!busy}
                      onChange={(e) =>
                        setRange({ ...range, start: e.target.value })
                      }
                    />
                  </label>
                  <label className="text-sm font-semibold">
                    End date (UTC)
                    <input
                      type="date"
                      className={field}
                      value={range.end}
                      min={range.start}
                      max={dates(1).end}
                      disabled={!!busy}
                      onChange={(e) =>
                        setRange({ ...range, end: e.target.value })
                      }
                    />
                  </label>
                </>
              )}
              <p className="text-xs text-dash-ink-secondary sm:col-span-2">
                {range.start} – {range.end} · UTC · Only submissions attributed
                to the selected campaign. Up to 5,000 leads per download; choose
                a shorter range for larger exports.
              </p>
            </div>
          )}
          <div className="mt-4 border-t border-dash-border pt-4 text-sm">
            <a
              className="font-semibold text-dash-accent underline underline-offset-4"
              href={`/api/meta/connect?clientId=${encodeURIComponent(clientId)}&feature=leads`}
              onClick={() => {
                connectionPending.current = true;
              }}
              target="_blank"
              rel="noopener noreferrer"
            >
              Connect or renew lead access ↗
            </a>
            <span className="mt-2 block text-xs text-dash-ink-secondary">
              Campaigns refresh when you return after connecting. Meta
              permissions and retention determine which leads are available.
            </span>
          </div>
        </>
      )}
      {permission && (
        <p className="mt-3 text-sm">
          Your Page administrator may need to grant Leads Access before you
          reconnect.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-500">
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mt-4 rounded-xl border border-dash-border p-3 text-sm"
        >
          {notice}
        </p>
      )}
    </section>
  );
}
