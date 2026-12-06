"use client";
import { useEffect, useRef, useState } from "react";
import type { LeadCampaign, LeadForm, LeadPage } from "@/lib/meta-leads/model";
const inputClass =
  "mt-1 min-h-10 w-full min-w-0 rounded-lg border border-dash-border bg-dash-bg px-3 py-2 text-sm";
const button =
  "min-h-10 rounded-lg border border-dash-border px-3 py-2 text-sm font-semibold text-dash-accent disabled:opacity-50";
export function MetaLeadsPanel({
  clientId,
  accountId,
}: {
  clientId: string;
  accountId: string;
}) {
  const [open, setOpen] = useState(false),
    [enabled, setEnabled] = useState<boolean | null>(null),
    [campaigns, setCampaigns] = useState<LeadCampaign[]>([]),
    [forms, setForms] = useState<LeadForm[]>([]),
    [campaignId, setCampaignId] = useState(""),
    [formKey, setFormKey] = useState(""),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [result, setResult] = useState<LeadPage | null>(null),
    [trail, setTrail] = useState<(string | undefined)[]>([undefined]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loaded, setLoaded] = useState(false),
    [permission, setPermission] = useState(false);
  const generation = useRef(0),
    abort = useRef<AbortController | null>(null),
    endpoint = `/api/clients/${encodeURIComponent(clientId)}/meta-leads`;
  useEffect(
    () => () => {
      generation.current++;
      abort.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (window.location.hash === "#instant-form-leads") {
      const element = document.getElementById("instant-form-leads");
      element?.setAttribute("open", "");
    }
  }, []);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetch(endpoint, {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        const value = await response.json();
        if (!response.ok)
          throw Error(value.error ?? "Lead access could not be checked.");
        if (!controller.signal.aborted) setEnabled(value.enabled);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    const timer = setTimeout(() => {
      const now = new Date(),
        today = now.toISOString().slice(0, 10);
      const query = new URLSearchParams(window.location.search);
      if (query.has("meta_ads_error"))
        setError(
          "Meta did not complete the lead connection. Try connecting again and verify Page lead access.",
        );
      else if (query.get("meta_ads_connected") === "1")
        setNotice(
          "Meta connection updated. Load lead campaigns to check the granted access.",
        );
      setEnd(today);
      setStart(
        new Date(Date.parse(today) - 6 * 86400000).toISOString().slice(0, 10),
      );
    }, 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [open, endpoint]);
  function clear() {
    generation.current++;
    abort.current?.abort();
    setBusy(false);
    setResult(null);
    setTrail([undefined]);
    setError("");
    setNotice("");
    setPermission(false);
  }
  async function request(
    action: "campaigns" | "forms" | "leads" | "export",
    after?: string,
    back = false,
  ) {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const version = ++generation.current;
    setBusy(true);
    setError("");
    setNotice("");
    setPermission(false);
    if (action !== "export") setResult(null);
    try {
      const form = forms.find((f) => `${f.pageId}:${f.id}` === formKey);
      if ((action === "leads" || action === "export") && !form)
        throw Error("Select a form first.");
      const payload = {
        action,
        accountId,
        ...(action === "campaigns" ? {} : { campaignId }),
        ...(form && (action === "leads" || action === "export")
          ? {
              pageId: form.pageId,
              formId: form.id,
              range: { start, end },
              ...(after ? { after } : {}),
            }
          : {}),
      };
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!response.ok) {
        const value = await response.json().catch(() => ({}));
        if (
          generation.current === version &&
          [401, 403].includes(response.status)
        )
          setPermission(true);
        throw Error(value.error ?? "Lead data could not load. Retry.");
      }
      if (action === "export") {
        const blob = await response.blob();
        if (generation.current !== version) return;
        const url = URL.createObjectURL(blob),
          a = document.createElement("a");
        a.href = url;
        a.download = `nextreport-leads-${campaignId}-${start}-${end}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setNotice(
          `Downloaded ${response.headers.get("X-Lead-Count") ?? ""} matching submissions for this form, campaign and UTC range.`,
        );
        return;
      }
      const value = await response.json();
      if (generation.current !== version) return;
      if (action === "campaigns") {
        setCampaigns(value.campaigns);
        setLoaded(true);
        setForms([]);
        setCampaignId("");
        setFormKey("");
        setTrail([undefined]);
      } else if (action === "forms") {
        setForms(value.forms);
        setFormKey("");
        setTrail([undefined]);
      } else {
        setResult(value);
        if (back) setTrail((old) => old.slice(0, -1));
        else if (after) setTrail((old) => [...old, after]);
        else setTrail([undefined]);
      }
    } catch (e) {
      if (generation.current === version && !controller.signal.aborted)
        setError(e instanceof Error ? e.message : "Lead data could not load.");
    } finally {
      if (generation.current === version) setBusy(false);
    }
  }
  const form = forms.find((f) => `${f.pageId}:${f.id}` === formKey),
    questions = [
      ...new Set((result?.leads ?? []).flatMap((l) => Object.keys(l.answers))),
    ].sort((a, b) => {
      const order = [
        "full_name",
        "first_name",
        "last_name",
        "email",
        "phone_number",
      ];
      const rank = (value: string) =>
        order.includes(value) ? order.indexOf(value) : 100;
      return rank(a) - rank(b) || a.localeCompare(b);
    });
  return (
    <details
      id="instant-form-leads"
      className="nre-meta-leads mt-5 rounded-2xl border border-dash-border bg-dash-bg p-3 sm:p-4"
      onToggle={(e) => {
        if (e.target !== e.currentTarget) return;
        setOpen(e.currentTarget.open);
        if (!e.currentTarget.open) {
          clear();
          setCampaigns([]);
          setForms([]);
          setCampaignId("");
          setFormKey("");
          setLoaded(false);
        }
      }}
    >
      <summary className="cursor-pointer text-lg font-bold text-dash-accent">
        Instant Form Leads &amp; downloads
      </summary>
      <p className="mt-3 text-sm">
        View submissions collected inside Meta Instant Forms. Website lead
        campaigns require your website form or CRM connection; conversion counts
        alone do not include contact details.
      </p>
      <p className="mt-2 text-xs text-dash-ink-secondary">
        Contacts load only when requested and are not stored in NextReport.
        Closing this section clears them from the view. Downloads contain
        personal information; share them only with authorized colleagues.
      </p>
      {enabled === null && (
        <p className="mt-3 text-sm">Checking lead access…</p>
      )}
      {enabled === false && (
        <p className="mt-3 rounded-lg border border-dash-border p-3 text-sm">
          Lead downloads are awaiting configuration and Meta approval for lead
          retrieval. Existing performance reporting continues to work.
        </p>
      )}
      {enabled && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              className={button}
              onClick={() => void request("campaigns")}
            >
              {busy
                ? "Loading…"
                : loaded
                  ? "Reload lead campaigns"
                  : "Load lead campaigns"}
            </button>
            <a
              className={button}
              href={`/api/meta/connect?clientId=${encodeURIComponent(clientId)}&feature=leads`}
             target="_blank" rel="noopener noreferrer" title="Opens in a new tab">
              Connect / renew lead access
            </a>
          </div>
          {loaded && !campaigns.length && (
            <p className="mt-3 text-sm">
              No lead-objective campaigns are available in this linked ad
              account.
            </p>
          )}
          {campaigns.length > 0 && (
            <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="min-w-0 text-sm">
                Lead campaign
                <select
                  className={inputClass}
                  aria-label="Lead campaign"
                  value={campaignId}
                  onChange={(e) => {
                    clear();
                    setCampaignId(e.target.value);
                    setForms([]);
                    setFormKey("");
                  }}
                >
                  <option value="">Select a campaign</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  className={button}
                  disabled={!campaignId || busy}
                  onClick={() => void request("forms")}
                >
                  Load available forms
                </button>
              </div>
              <label className="min-w-0 text-sm sm:col-span-2">
                Form on the campaign’s Pages
                <select
                  className={inputClass}
                  aria-label="Form on the campaign’s Pages"
                  value={formKey}
                  onChange={(e) => {
                    clear();
                    setFormKey(e.target.value);
                  }}
                >
                  <option value="">Select a form</option>
                  {forms.map((f) => (
                    <option
                      key={`${f.pageId}:${f.id}`}
                      value={`${f.pageId}:${f.id}`}
                    >
                      {f.pageName} · {f.name} · {f.status}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-dash-ink-secondary sm:col-span-2">
                Forms belong to Pages and may be shared by campaigns. Results
                below include only submissions whose ad belongs to the selected
                campaign. Organic and unattributed submissions are excluded.
                Website-only campaigns or Pages without assigned lead access may
                have no available forms.
              </p>
              <label className="min-w-0 text-sm">
                From (UTC)
                <input
                  className={inputClass}
                  type="date"
                  value={start}
                  onChange={(e) => {
                    clear();
                    setStart(e.target.value);
                  }}
                />
              </label>
              <label className="min-w-0 text-sm">
                Through (UTC)
                <input
                  className={inputClass}
                  type="date"
                  value={end}
                  onChange={(e) => {
                    clear();
                    setEnd(e.target.value);
                  }}
                />
              </label>
            </div>
          )}
          {form && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !start || !end}
                className={`nre-leads-primary ${button}`}
                onClick={() => void request("leads")}
              >
                View matching leads
              </button>
              <button
                type="button"
                disabled={busy || !start || !end}
                className={button}
                onClick={() => void request("export")}
              >
                Download matching leads CSV
              </button>
            </div>
          )}
          <p className="mt-2 text-xs">
            Choose up to 90 recent UTC days. Meta retention and Page access can
            limit availability. Exports include all available matching leads for
            this form and range, up to 5,000; larger requests ask you to narrow
            the range instead of downloading a partial file.
          </p>
        </>
      )}
      {permission && (
        <p className="mt-3 text-sm">
          Ask the Page’s administrator to verify your Leads Access assignment,
          then connect or renew lead access above. Reconnecting does not by
          itself grant business or Page privileges.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-500">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm">
          {notice}
        </p>
      )}
      {result && (
        <div className="mt-4 min-w-0">
          <p className="text-sm font-semibold">
            {result.leads.length} matching leads on page {trail.length}
          </p>
          <p className="mt-1 text-xs">
            These are form submissions, not unique people, qualified leads or
            verified customers. Ads reporting counts may differ because of
            attribution and availability.{" "}
            {result.filtered
              ? "Some returned submissions did not match the campaign or date filters. "
              : ""}
            {result.after
              ? "More submissions may be available on the next page."
              : "End of the available form submissions for this request."}
          </p>
          {result.leads.length > 0 && (
            <p className="mt-2 text-xs text-dash-ink-secondary">
              Scroll the table horizontally to see all answers and submission
              details.
            </p>
          )}
          {result.leads.length > 0 && (
            <div className="mt-3 max-h-[32rem] overflow-auto rounded-lg border border-dash-border">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  Instant Form lead submissions
                </caption>
                <thead>
                  <tr>
                    {questions.map((q) => (
                      <th
                        key={`answer:${q}`}
                        className="min-w-36 border-b border-dash-border p-3"
                      >
                        {q.replaceAll("_", " ")}
                      </th>
                    ))}
                    {["Submitted (UTC)", "Ad", "Lead ID"].map((q) => (
                      <th
                        key={`metadata:${q}`}
                        className="min-w-36 border-b border-dash-border p-3"
                      >
                        {q}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.leads.map((l) => (
                    <tr key={l.id}>
                      {questions.map((q) => (
                        <td
                          key={q}
                          className="max-w-80 whitespace-pre-wrap break-words p-3 align-top"
                        >
                          {(Object.hasOwn(l.answers, q)
                            ? l.answers[q]
                            : []
                          ).join(" | ") || "—"}
                        </td>
                      ))}
                      <td className="p-3 align-top">{l.createdTime}</td>
                      <td className="p-3 align-top">{l.adName}</td>
                      <td className="p-3 align-top">{l.id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || trail.length < 2}
              className={button}
              onClick={() =>
                void request("leads", trail[trail.length - 2], true)
              }
            >
              Previous page
            </button>
            <button
              type="button"
              disabled={busy || !result.after}
              className={button}
              onClick={() => void request("leads", result.after ?? undefined)}
            >
              Next page
            </button>
            <button type="button" className={button} onClick={clear}>
              Clear displayed contacts
            </button>
          </div>
        </div>
      )}
    </details>
  );
}
