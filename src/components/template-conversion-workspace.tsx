"use client";
import { RefreshIcon } from "./refresh-icon";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CONVERSION_CHECKS,
  CONVERSION_CHECK_LABELS,
  CONVERSION_LABELS,
} from "@/lib/template-conversions/policy";
type RequestItem = {
  id: string;
  name: string;
  originalFileName: string;
  requirements: string;
  status: string;
  customerMessage: string;
  estimatedReadyAt: string | null;
  mappedTemplateId: string | null;
  reviewNotes?: string;
  approvedBy?: string | null;
  updatedAt: string;
  createdAt: string;
  client: { id: string; accountName: string } | null;
  user?: { email: string };
};
const control =
  "min-h-11 w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm text-dash-ink";
const button =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-dash-border px-3 py-2 text-sm font-semibold disabled:opacity-50";
export function TemplateConversionWorkspace({
  admin = false,
  focusRequestId,
}: {
  admin?: boolean;
  focusRequestId?: string;
}) {
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [selectedRequestId, setSelectedRequestId] = useState(focusRequestId);
  const [loaded, setLoaded] = useState(false);
  const [items, setItems] = useState<RequestItem[]>([]),
    [clients, setClients] = useState<
      Array<{ id: string; accountName: string }>
    >([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [history, setHistory] = useState(false);
  const load = useCallback(async () => {
    const res = await fetch(
      admin
        ? `/api/admin/template-conversions?${focusRequestId ? `request=${encodeURIComponent(focusRequestId)}` : `history=${history ? 1 : 0}&page=${page}&q=${encodeURIComponent(search)}`}`
        : "/api/template-conversions",
      { cache: "no-store" },
    );
    const data = await res.json();
    if (!res.ok) throw Error(data.error ?? "Could not load template requests.");
    if (!Array.isArray(data.requests))
      throw Error("Could not load template requests. Please try again.");
    setTotal(data.total ?? data.requests.length);
    setItems(data.requests);
    setClients(data.clients ?? []);
    setLoaded(true);
    setError("");
  }, [admin, history, focusRequestId, page, search]);
  useEffect(() => {
    const refresh = () => void load().catch((e) => setError(e.message));
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/template-conversions", {
        method: "POST",
        body: new FormData(form),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error ?? "Upload failed.");
      form.reset();
      if (typeof data.id === "string") setSelectedRequestId(data.id);
      setNotice(
        data.notifications?.receiptSent
          ? "Submitted. A confirmation email with your uploaded PowerPoint has been sent."
          : "Submitted. Your confirmation email is queued for delivery. Track your request below.",
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }
  const featured =
    items.find((item) => item.id === selectedRequestId) ?? items[0];
  const otherItems = items.filter((item) => item.id !== featured?.id);
  const latest = featured?.id === items[0]?.id;
  const renderCard = (item: RequestItem) => (
    <ConversionCard
      key={`${item.id}-${item.updatedAt}`}
      item={item}
      admin={admin}
      onSaved={async (message) => {
        if (message) setNotice(message);
        await load();
      }}
    />
  );
  return (
    <div className={admin ? "space-y-5" : "space-y-3"}>
      {!admin && (
        <>
          <div className="space-y-1">
            <h3 className="text-base font-semibold">
              Upload your own template
            </h3>
            <p className="text-xs text-dash-ink-secondary">
              Usually 3 business days after requirements are confirmed. Complex
              decks may take longer.
            </p>
          </div>
          <form
            onSubmit={submit}
            className="nre-template-upload grid gap-3 sm:grid-cols-2"
          >
            <label className="block text-sm font-semibold">
              Template name
              <input name="name" required maxLength={80} className={control} />
            </label>
            <label className="block text-sm font-semibold">
              Client
              <select aria-label="Client" name="clientId" className={control}>
                <option value="">Reusable across my clients</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.accountName}
                  </option>
                ))}
              </select>
            </label>
            <div className="min-w-0">
              <label
                htmlFor="template-conversion-file"
                className="block text-sm font-semibold"
              >
                Your original PowerPoint
              </label>
              <input
                id="template-conversion-file"
                name="file"
                required
                type="file"
                accept=".pptx"
                aria-describedby="template-conversion-file-help"
                className="mt-1 block w-full min-w-0 text-sm"
              />
              <p
                id="template-conversion-file-help"
                className="mt-1 text-xs text-dash-ink-secondary"
              >
                PPTX · up to 4 MB. Remove confidential data and macros. Approval
                required before use.
              </p>
            </div>
            <label className="block text-sm font-semibold">
              Requirements (optional)
              <textarea
                name="requirements"
                maxLength={4000}
                rows={2}
                placeholder="Colors, layouts or client-specific requirements"
                className={control}
              />
            </label>
            <button
              disabled={busy}
              className={`${button} nre-account-primary justify-self-start bg-dash-accent sm:col-span-2`}
            >
              {busy ? "Submitting…" : "Submit for conversion"}
            </button>
          </form>
          <p className="text-xs text-dash-ink-secondary">
            We’ll email when it’s ready. Existing reports stay unchanged.
          </p>
        </>
      )}
      {admin && (
        <p className="text-sm text-dash-ink-secondary">
          {total} {history ? "closed" : "active"} requests. Showing up to 50 per
          page. Closed requests keep their files and review history.
        </p>
      )}
      {admin && (
        <div className="flex flex-wrap gap-3">
          {!focusRequestId && (
            <button
              onClick={() => {
                setPage(1);
                setHistory((v) => !v);
              }}
              className={button}
            >
              {history ? "Show active queue" : "Show closed requests"}
            </button>
          )}
          {focusRequestId && (
            <Link href="/admin/templates" className={button}>
              All template requests
            </Link>
          )}
          <button
            onClick={() => void load().catch((e) => setError(e.message))}
            className={`${button} gap-2`}
          >
            <RefreshIcon />{" "}
            Refresh
          </button>
        </div>
      )}
      {admin && !focusRequestId && (
        <>
          <form
            className="flex flex-wrap gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setSearch(
                String(new FormData(e.currentTarget).get("q") ?? "").trim(),
              );
            }}
          >
            <input
              name="q"
              aria-label="Search template requests"
              placeholder="Search template, email or client"
              maxLength={120}
              className={`${control} max-w-sm`}
            />
            <button className={button}>Search requests</button>
          </form>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button
              disabled={page === 1}
              className={button}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous page
            </button>
            <span>Page {page}</span>
            <button
              disabled={page * 50 >= total}
              className={button}
              onClick={() => setPage((p) => p + 1)}
            >
              Next page
            </button>
          </div>
        </>
      )}
      {error && (
        <div role="alert" className="text-sm text-dash-error">
          <p>{error}</p>
          <button
            type="button"
            onClick={() =>
              void load()
                .then(() => setError(""))
                .catch((e) => setError(e.message))
            }
            className="mt-2 font-semibold text-dash-accent underline"
          >
            Try again
          </button>
        </div>
      )}
      {!admin &&
        loaded &&
        !busy &&
        selectedRequestId &&
        !items.some((item) => item.id === selectedRequestId) && (
          <p role="alert" className="text-sm text-dash-error">
            This submission isn’t available for this account. Sign in with the
            email used to upload it.
          </p>
        )}
      {notice && (
        <p role="status" className="text-sm text-dash-success">
          {notice}
        </p>
      )}
      {items.length === 0 ? (
        error ? null : (
          <p className="text-sm text-dash-ink-secondary">
            {!loaded
              ? "Loading template requests…"
              : admin && focusRequestId
                ? "This template request is unavailable. Open all template requests to find it."
                : "No template requests yet."}
          </p>
        )
      ) : admin ? (
        items.map(renderCard)
      ) : (
        <>
          <h3 className="text-sm font-semibold text-dash-ink">
            {latest ? "Latest submission" : "Your submission"}
          </h3>
          {renderCard(featured)}
          {otherItems.length > 0 && (
            <details
              key={featured.id}
              className="border-t border-dash-border pt-4"
            >
              <summary className="cursor-pointer text-sm font-semibold text-dash-accent">
                {latest ? "Earlier submissions" : "Other submissions"} (
                {otherItems.length})
              </summary>
              <div className="mt-4 space-y-4">{otherItems.map(renderCard)}</div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
function ConversionCard({
  item,
  admin,
  onSaved,
}: {
  item: RequestItem;
  admin: boolean;
  onSaved: (message?: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [checks, setChecks] = useState<Record<string, boolean>>({});
  async function send(
    body: FormData | Record<string, unknown>,
    method: "POST" | "PATCH" | "DELETE",
    endpoint?: string,
  ) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        endpoint ?? `/api/admin/template-conversions/${item.id}`,
        {
          method,
          ...(body instanceof FormData
            ? { body }
            : {
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  ...body,
                  expectedVersion: item.updatedAt,
                }),
              }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw Error(data.error ?? "Update failed.");
      await onSaved(
        data.removed
          ? "Submission removed. You can upload a replacement above."
          : data.emailSent === false
            ? "Published. The in-app status is updated, but the email could not be sent."
            : undefined,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed.");
    } finally {
      setBusy(false);
    }
  }
  const [closing, setClosing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const closed = ["APPROVED", "REJECTED", "CLOSED", "REMOVED"].includes(
    item.status,
  );
  return (
    <article className="space-y-3 rounded-xl border border-dash-border bg-dash-bg/30 p-4">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="min-w-0 max-w-full break-words font-semibold">
          {item.name}
        </h3>
        <span className="rounded-full border border-dash-border px-2 py-1 text-xs font-semibold">
          {CONVERSION_LABELS[item.status] ?? item.status}
        </span>
      </div>
      <p className="break-words text-xs text-dash-ink-secondary">
        {item.client?.accountName ?? "Reusable template"}
        {admin && item.user?.email ? ` · ${item.user.email}` : ""}
      </p>
      <p className="text-xs text-dash-ink-secondary">
        Submitted{" "}
        {new Date(item.createdAt).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "Asia/Kolkata",
        })}
      </p>
      {admin && (
        <p className="break-words text-xs text-dash-ink-secondary">
          Source: {item.originalFileName} · Last updated:{" "}
          {new Date(item.updatedAt).toLocaleString("en-IN", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Asia/Kolkata",
          })}{" "}
          IST
        </p>
      )}
      {item.estimatedReadyAt && (
        <p className="text-sm font-medium">
          Estimated completion:{" "}
          {new Date(item.estimatedReadyAt).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "Asia/Kolkata",
          })}
        </p>
      )}
      {item.customerMessage && (
        <p className="break-words whitespace-pre-wrap text-sm">
          {item.customerMessage}
        </p>
      )}
      <p className="break-words whitespace-pre-wrap text-sm text-dash-ink-secondary">
        {item.requirements}
      </p>
      <div className="flex flex-wrap gap-2">
        {admin && (
          <a
            className={button}
            href={`/api/template-conversions/${item.id}/download`}
          >
            Download uploaded PowerPoint
          </a>
        )}
        {item.mappedTemplateId && (admin || item.status === "APPROVED") && (
          <a
            className={`${button} nre-account-primary bg-dash-accent text-white hover:bg-dash-accent-hover`}
            href={`/api/template-conversions/${item.id}/download?kind=preview`}
          >
            Download sample report
          </a>
        )}
        {admin &&
          item.mappedTemplateId &&
          ["MONTHLY", "DAILY", "COMPARISON", "STRESS"].map((kind) => (
            <a
              key={kind}
              className={button}
              href={`/api/template-conversions/${item.id}/download?kind=qa&reportType=${kind}`}
            >
              {kind.toLowerCase()} QA sample
            </a>
          ))}
        {admin && item.mappedTemplateId && (
          <a
            className={button}
            href={`/api/template-conversions/${item.id}/download?kind=mapped`}
          >
            Download mapped template
          </a>
        )}
        {item.status === "APPROVED" && (
          <Link
            className={`${button} nre-account-primary bg-dash-accent text-white hover:bg-dash-accent-hover`}
            href={
              item.client
                ? `/clients/${item.client.id}/reports/new`
                : "/clients"
            }
          >
            Start a report →
          </Link>
        )}
      </div>
      {admin && item.reviewNotes && (
        <details className="rounded-lg border border-dash-border p-3">
          <summary className="cursor-pointer text-sm font-semibold">
            Approval evidence{item.approvedBy ? ` · ${item.approvedBy}` : ""}
          </summary>
          <pre className="mt-2 whitespace-pre-wrap break-words text-xs">
            {item.reviewNotes}
          </pre>
        </details>
      )}
      {!admin && (
        <div className="border-t border-dash-border pt-3">
          <button
            type="button"
            disabled={busy}
            className={button}
            onClick={() => setRemoving(!removing)}
          >
            {removing ? "Keep submission" : "Remove submission"}
          </button>
          {removing && (
            <div className="mt-3 space-y-3">
              <p className="text-sm text-dash-ink-secondary">
                Remove this submission from your list and stop its review?
                Approved designs and existing reports stay unchanged. Upload a
                replacement using the form above.
              </p>
              <button
                type="button"
                disabled={busy}
                className={button}
                onClick={() =>
                  void send(
                    {},
                    "DELETE",
                    `/api/template-conversions/${item.id}`,
                  )
                }
              >
                Confirm removal
              </button>
            </div>
          )}
        </div>
      )}
      {!admin && item.status === "NEEDS_INFO" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(
              {
                requirements: String(
                  new FormData(e.currentTarget).get("requirements"),
                ),
              },
              "PATCH",
              `/api/template-conversions/${item.id}`,
            );
          }}
        >
          <label className="block text-sm font-semibold">
            Update your requirements
            <textarea
              name="requirements"
              defaultValue={item.requirements}
              required
              maxLength={4000}
              className={control}
            />
          </label>
          <button
            disabled={busy}
            className={`${button} nre-account-primary bg-dash-accent text-white hover:bg-dash-accent-hover`}
          >
            Send information
          </button>
        </form>
      )}
      {admin && (
        <div className="space-y-3 border-t border-dash-border pt-3">
          <p className="text-xs text-dash-ink-secondary">
            {item.status === "APPROVED"
              ? "Done: this template is approved and available to the customer."
              : closed
                ? "This request is in closed history."
                : "Mark done by validating the converted deck and approving it after quality review. Close duplicate, test or withdrawn requests below."}
          </p>
          {!closed && (
            <button
              type="button"
              disabled={busy}
              className={button}
              onClick={() => setClosing(!closing)}
            >
              {closing ? "Cancel closing" : "Close request"}
            </button>
          )}
          {closing && !closed && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void send(
                  {
                    action: "close",
                    customerMessage: String(
                      new FormData(e.currentTarget).get("reason"),
                    ),
                  },
                  "PATCH",
                );
              }}
            >
              <label className="block text-sm font-semibold">
                Reason shown to customer
                <textarea
                  name="reason"
                  required
                  maxLength={2000}
                  className={control}
                />
              </label>
              <p className="text-xs text-dash-ink-secondary">
                Moves this request to closed history and keeps its files. It
                does not publish a template or send an email.
              </p>
              <button
                disabled={busy}
                className={`${button} nre-account-primary bg-dash-accent text-white`}
              >
                Confirm close request
              </button>
            </form>
          )}
          {["CLOSED", "REJECTED"].includes(item.status) && (
            <button
              type="button"
              disabled={busy}
              className={button}
              onClick={() => void send({ action: "reopen" }, "PATCH")}
            >
              Reopen request
            </button>
          )}
        </div>
      )}
      {admin && !closed && (
        <>
          <form
            className="space-y-3 border-t border-dash-border pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const date = String(data.get("date") ?? "");
              void send(
                {
                  action: "update",
                  status: String(data.get("status")),
                  customerMessage: String(data.get("message") ?? ""),
                  estimatedReadyAt: date
                    ? new Date(`${date}T12:00:00+05:30`).toISOString()
                    : null,
                },
                "PATCH",
              );
            }}
          >
            <label className="block text-sm font-semibold">
              Status
              <select
                aria-label="Request status"
                name="status"
                className={control}
                defaultValue={
                  ["IN_PROGRESS", "NEEDS_INFO", "REJECTED"].includes(
                    item.status,
                  )
                    ? item.status
                    : "IN_PROGRESS"
                }
              >
                <option value="IN_PROGRESS">In progress</option>
                <option value="NEEDS_INFO">Need customer information</option>
                <option value="REJECTED">Unable to convert</option>
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Estimated completion date
              <input
                type="date"
                name="date"
                defaultValue={item.estimatedReadyAt?.slice(0, 10)}
                className={control}
              />
            </label>
            <label className="block text-sm font-semibold">
              Message shown to customer
              <textarea
                name="message"
                defaultValue={item.customerMessage}
                maxLength={2000}
                className={control}
              />
            </label>
            <p className="text-xs text-dash-ink-secondary">
              Status and messages appear in the customer’s Account settings.
              These updates do not send email; publishing sends the ready
              notification.
            </p>
            <button disabled={busy} className={button}>
              Update request
            </button>
          </form>
          {["IN_PROGRESS", "READY_FOR_REVIEW"].includes(item.status) && (
            <form
              className="space-y-3 border-t border-dash-border pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                form.set("expectedVersion", item.updatedAt);
                void send(form, "POST");
              }}
            >
              <p className="text-sm">
                Map the original design offline into a supported renderer
                template. Upload the converted deck to validate it and generate
                a sample; this does not publish it.
              </p>
              <input
                name="name"
                aria-label="Converted template name"
                defaultValue={item.name}
                required
                maxLength={80}
                className={control}
              />
              <select
                name="variant"
                aria-label="Renderer base variant"
                className={control}
              >
                <option value="DARK">Dark base</option>
                <option value="LIGHT">Light base</option>
              </select>
              <input
                name="file"
                aria-label="Converted PowerPoint"
                type="file"
                accept=".pptx"
                required
                className="block w-full min-w-0 text-sm"
              />
              <button disabled={busy} className={button}>
                Validate converted template
              </button>
            </form>
          )}
          {item.status === "READY_FOR_REVIEW" && (
            <form
              className="space-y-3 border-t border-dash-border pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                void send(
                  {
                    action: "publish",
                    checks,
                    reviewNotes: String(
                      new FormData(e.currentTarget).get("notes"),
                    ),
                  },
                  "PATCH",
                );
              }}
            >
              <h4 className="font-semibold">Staff quality approval</h4>
              <p className="text-sm">
                Review representative weekly, monthly and daily/comparison
                reports, including long names and many campaigns/ad sets. Verify
                the mapped deck and Slides export manually.
              </p>
              {CONVERSION_CHECKS.map((key) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={!!checks[key]}
                    onChange={(e) =>
                      setChecks({ ...checks, [key]: e.target.checked })
                    }
                  />
                  {CONVERSION_CHECK_LABELS[key]}
                </label>
              ))}
              <label className="block text-sm font-semibold">
                Review evidence
                <textarea
                  name="notes"
                  required
                  minLength={20}
                  maxLength={8000}
                  placeholder="Sample reports, date ranges, numeric reconciliation and overflow checks reviewed"
                  className={control}
                />
              </label>
              <button
                disabled={
                  busy || !CONVERSION_CHECKS.every((key) => checks[key])
                }
                className={`${button} nre-account-primary bg-dash-accent`}
              >
                Mark done — approve and publish
              </button>
            </form>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-dash-error">
          {error}
        </p>
      )}
    </article>
  );
}
