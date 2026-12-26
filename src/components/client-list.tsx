"use client";

import { useMemo, useState } from "react";
import { performanceClientSlugs } from "@/lib/performance-client-slug";
import { automationHref } from "@/lib/report-schedules/navigation";
import Link from "./intent-link";
import { ReminderLabel } from "./report-reminder-dashboard";
import { reminderStatus, type ReminderView } from "@/lib/report-reminders/model";
import { clientActivityDate, clientPerformanceHref, type ClientConnectionState } from "@/lib/client-card-summary";
import type { Currency } from "@/generated/prisma/enums";

const PAGE_SIZE = 12;
const MAX_PAGE_BUTTONS = 5;

function getPageWindow(current: number, total: number): (number | "ellipsis")[] {
  if (total <= MAX_PAGE_BUTTONS) return Array.from({ length: total }, (_, i) => i + 1);

  const half = Math.floor(MAX_PAGE_BUTTONS / 2);
  let start = Math.max(1, current - half);
  let end = start + MAX_PAGE_BUTTONS - 1;
  if (end > total) {
    end = total;
    start = end - MAX_PAGE_BUTTONS + 1;
  }

  const window: (number | "ellipsis")[] = [];
  if (start > 1) {
    window.push(1);
    if (start > 2) window.push("ellipsis");
  }
  for (let p = start; p <= end; p++) window.push(p);
  if (end < total) {
    if (end < total - 1) window.push("ellipsis");
    window.push(total);
  }
  return window;
}

function PageButton({
  children,
  active,
  disabled,
  onClick,
  ariaLabel,
}: {
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-current={active ? "page" : undefined}
      className={`rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors ${
        disabled
          ? "cursor-not-allowed bg-dash-card text-dash-ink-secondary/50"
          : active
            ? "bg-dash-accent text-dash-ink"
            : "bg-dash-card text-dash-ink hover:bg-dash-border"
      }`}
    >
      {children}
    </button>
  );
}

function Pagination({
  page,
  totalPages,
  totalCount,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalCount: number;
  onPageChange: (page: number) => void;
}) {
  const rangeStart = (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, totalCount);

  return (
    <nav aria-label="Client list pagination" className="mt-8 flex flex-col items-center gap-3">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <PageButton disabled={page === 1} onClick={() => onPageChange(page - 1)} ariaLabel="Previous page">
          ← Previous
        </PageButton>
        {getPageWindow(page, totalPages).map((item, i) =>
          item === "ellipsis" ? (
            <span key={`ellipsis-${i}`} className="px-1 text-[15px] text-dash-ink-secondary">
              …
            </span>
          ) : (
            <PageButton key={item} active={item === page} onClick={() => onPageChange(item)} ariaLabel={`Page ${item}`}>
              {item}
            </PageButton>
          ),
        )}
        <PageButton disabled={page === totalPages} onClick={() => onPageChange(page + 1)} ariaLabel="Next page">
          Next →
        </PageButton>
      </div>
      <p className="text-[14px] text-dash-ink-secondary">
        Showing {rangeStart}–{rangeEnd} of {totalCount} client{totalCount === 1 ? "" : "s"}
      </p>
    </nav>
  );
}

export interface ClientListItem {
  id: string;
  accountName: string;
  currency: Currency;
  timezone: string;
  hasPreviousMonthData: boolean;
  previousMonthDataUpdatedAt: string | null;
  hasGa4Property: boolean;
  ga4PropertyName: string | null;
  metaConnection?: ClientConnectionState;
  ga4Connection?: ClientConnectionState;
  gscConnection?: ClientConnectionState;
  gscSiteName?: string | null;
  metaAccountName?: string | null;
  lastReportAt?: string | null;
  nextScheduleAt?: string | null;
  nextScheduleTimezone?: string;
  lastReportSentAt?: string | null;
  reminder?: ReminderView | null;
  reminderNow?: string;
}

type ClientFilter = "all" | "due" | "automation" | "issues";
export function matchesClientFilter(client: ClientListItem, filter: ClientFilter) {
  if (filter === "automation") return !!client.nextScheduleAt;
  if (filter === "issues") return [client.metaConnection, client.ga4Connection, client.gscConnection].includes("reconnect");
  if (filter === "due") return !!client.reminder && !!client.reminderNow && ["overdue", "today", "approaching"].includes(reminderStatus(client.reminder, new Date(client.reminderNow ?? 0)).state);
  return true;
}
export function clientDueTime(client: ClientListItem) {
  return client.reminder?.enabled ? Date.parse(client.reminder.nextDueAt) : Infinity;
}
function ActionIcon({ kind }: { kind: "settings" | "performance" | "calendar" }) {
  return <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{kind === "settings" ? <><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></> : kind === "performance" ? <><path d="M4 20V4m0 16h16M8 15l4-5 4 2 4-7"/></> : <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18"/></>}</svg>;
}

function SearchIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3-3" strokeLinecap="round" />
    </svg>
  );
}

function StatusChip({
  tone,
  label,
  title,
}: {
  tone: "neutral" | "good" | "warn" | "info";
  label: string;
  title?: string;
}) {
  const toneClass =
    tone === "good"
      ? "nre-dash-status nre-dash-status--good"
      : tone === "warn"
        ? "nre-dash-status nre-dash-status--warn"
        : tone === "info"
          ? "nre-dash-status nre-dash-status--info"
          : "nre-dash-status nre-dash-status--neutral";

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${toneClass}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${
          tone === "good" ? "bg-emerald-400" : tone === "warn" ? "bg-amber-400" : tone === "info" ? "bg-sky-400" : "bg-dash-ink-secondary"
        }`}
      />
      {label}
    </span>
  );
}

function ClientCard({ client, slug, scheduling = false }: { client: ClientListItem; slug: string; scheduling?: boolean }) {
  const wizard = `/clients/${encodeURIComponent(slug)}/reports/new`;
  const automation = automationHref(client.id, client.accountName);
  const automationLabel = client.nextScheduleAt ? "Manage automation" : "Automate reporting";
  const reminderState = client.reminder && client.reminderNow ? reminderStatus(client.reminder, new Date(client.reminderNow ?? 0)).state : null;
  return (
    <article className="nre-client-card flex flex-col overflow-hidden rounded-xl border border-dash-border bg-dash-card transition-colors hover:border-dash-accent/70">
      <div className="space-y-2.5 px-4 py-3 sm:px-5 sm:py-4">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="break-words text-[17px] font-semibold leading-snug text-dash-ink">
              <Link href={`/clients/${client.id}`} className="hover:underline focus-visible:outline-dash-accent">{client.accountName}</Link>
            </h3>
          </div>
          <Link href={`/clients/${client.id}`} aria-label={`Client settings for ${client.accountName}`} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-dash-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-accent"><ActionIcon kind="settings"/>Settings</Link>
        </div>
        <div className="flex flex-wrap gap-1.5" aria-label="Platform connections">
          {([ ["Meta", client.metaConnection, client.metaAccountName], ["GA4", client.ga4Connection, client.ga4PropertyName], ["Search Console", client.gscConnection ?? "not-linked", client.gscSiteName] ] as const).map(([platform, status, name]) => status ? (
            <Link key={platform} href={`/clients/${client.id}#${platform === "GA4" ? "website-analytics" : platform === "Search Console" ? "search-console" : "provider-meta"}`} className="nre-client-connection-link rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-accent"><StatusChip tone={status === "connected" ? "good" : status === "reconnect" ? "warn" : "neutral"} label={`${platform} ${status === "connected" ? "connected" : status === "reconnect" ? "reconnect" : "not linked"}`} title={status === "connected" ? name ?? `${platform} linked` : status === "reconnect" ? `Reconnect ${platform} in Client settings` : `Link ${platform} to this client`} /></Link>
          ) : null)}
        </div>
        {client.nextScheduleAt && <span className="inline-flex items-center gap-1.5 rounded-lg bg-dash-accent/10 px-2 py-1 text-xs font-semibold text-dash-accent"><ActionIcon kind="calendar"/>Report automation active</span>}
        <dl className="nre-client-activity flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-dash-ink-secondary">
          <div className="inline-flex flex-wrap gap-x-1"><dt>Last report:</dt><dd>{client.lastReportAt ? <time dateTime={client.lastReportAt} title={client.timezone}>{clientActivityDate(client.lastReportAt, client.timezone)}</time> : "No reports yet"}</dd></div>
          {client.nextScheduleAt && <div className="inline-flex flex-wrap gap-x-1"><dt>Next automated draft:</dt><dd><time dateTime={client.nextScheduleAt} title={`Scheduled draft · ${client.nextScheduleTimezone ?? client.timezone}`}>{clientActivityDate(client.nextScheduleAt, client.nextScheduleTimezone ?? client.timezone, true)}</time></dd></div>}
          {client.lastReportSentAt && <div className="inline-flex flex-wrap gap-x-1"><dt>Last sent:</dt><dd>{clientActivityDate(client.lastReportSentAt,client.timezone)}</dd></div>}
        </dl>
        {client.metaConnection === "reconnect" && <Link href={`/clients/${client.id}#provider-meta`} className="inline-flex min-h-8 items-center text-sm font-semibold text-amber-700 underline dark:text-amber-300">Reconnect Meta to sync data →</Link>}
        <p className="nre-client-reminder text-[13px] font-medium">{client.reminder ? <Link href={`/reports?tab=todo&client=${client.id}`} className={`inline-flex min-h-8 items-center gap-2 rounded-lg px-2 py-1 hover:underline ${reminderState === "overdue" ? "nre-client-due-overdue" : ["today", "approaching"].includes(reminderState ?? "") ? "nre-client-due-soon" : ""}`}><ActionIcon kind="calendar"/><ReminderLabel reminder={client.reminder} now={client.reminderNow??new Date().toISOString()}/></Link> : <Link href={`/reports?tab=todo&client=${encodeURIComponent(client.id)}&setup=1`} className="text-dash-accent hover:underline">Set report task →</Link>}</p>
      </div>
      <div className="nre-client-card__divider mt-auto grid grid-cols-2 gap-2 border-t border-dash-border px-4 py-2.5 sm:px-5">
        <Link href={scheduling ? automation : wizard} aria-label={`${scheduling ? automationLabel : "Generate report"} for ${client.accountName}`} className="col-span-2 inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-dash-accent px-4 py-3 text-center text-[13px] font-semibold text-[#102033] shadow-sm transition hover:bg-dash-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-accent">{scheduling ? automationLabel : "Generate report"} <span aria-hidden="true">→</span></Link>
        <nav aria-label={`Quick links for ${client.accountName}`} className="col-span-2 grid grid-cols-2 gap-2">
          {[
            {href: clientPerformanceHref(client, slug), label: "View performance", icon: "performance" as const},
            {href: scheduling ? wizard : automation, label: scheduling ? "Generate report" : automationLabel, icon: "calendar" as const},
          ].map(action => <Link key={action.label} href={action.href} className="nre-client-quick-action inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-center text-xs font-semibold text-dash-accent hover:bg-dash-accent/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-accent"><ActionIcon kind={action.icon}/>{action.label}</Link>)}
        </nav>
      </div>
    </article>
  );
}

export function ClientList({ clients, totalCount, scheduling = false }: { clients: ClientListItem[]; totalCount: number; scheduling?: boolean }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("due");
  const [filter, setFilter] = useState<ClientFilter>("all");

  // Duplicate names must resolve against the whole owner list, even after filtering.
  const slugs = useMemo(() => performanceClientSlugs(clients), [clients]);
  const filtered = clients.filter((client) =>
    client.accountName.toLowerCase().includes(search.trim().toLowerCase()) && matchesClientFilter(client, filter),
  );
  if (sort === "due") {
    filtered.sort((a, b) => clientDueTime(a) - clientDueTime(b) || a.accountName.localeCompare(b.accountName));
  } else if (sort !== "recent") {
    filtered.sort((a, b) => a.accountName.localeCompare(b.accountName, undefined, { sensitivity: "base", numeric: true }) * (sort === "name-desc" ? -1 : 1));
  }
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

  const [prevTotalPages, setPrevTotalPages] = useState(totalPages);
  if (totalPages !== prevTotalPages) {
    setPrevTotalPages(totalPages);
    setPage((p) => Math.min(p, totalPages));
  }

  const [prevSearch, setPrevSearch] = useState(search);
  if (search !== prevSearch) {
    setPrevSearch(search);
    setPage(1);
  }

  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 rounded-xl border border-dash-border bg-dash-card/50 p-3 sm:flex-row sm:items-center">
      <div className="relative min-w-0 flex-1">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-dash-ink-secondary">
          <SearchIcon />
        </span>
        <input
          type="search"
          value={search}
          onChange={(e) => { setSearch(e.target.value); }}
          placeholder="Search clients…"
          aria-label="Search clients"
          className="nre-dash-surface w-full rounded-lg border border-dash-border bg-dash-bg py-2.5 pl-10 pr-10 text-[14px] text-dash-ink placeholder:text-dash-ink-secondary [&::-webkit-search-cancel-button]:appearance-none outline-none focus:border-dash-accent focus:ring-2 focus:ring-dash-accent/30"
        />
        {search ? (
          <button
            type="button"
            onClick={() => { setSearch(""); }}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-dash-ink-secondary hover:bg-dash-border hover:text-dash-ink"
          >
            ×
          </button>
        ) : null}
      </div>
      <label className="flex items-center gap-2 text-[12px] text-dash-ink-secondary"><span>Sort</span><select aria-label="Sort clients" value={sort} onChange={e => { setSort(e.target.value); setPage(1); }} className="min-w-0 flex-1 rounded-lg border border-dash-border bg-dash-bg px-3 py-2.5 text-[13px] text-dash-ink outline-none focus:border-dash-accent sm:w-44"><option value="recent">Recently added</option><option value="due">Next report due</option><option value="name-asc">Name: A–Z</option><option value="name-desc">Name: Z–A</option></select></label>
      </div>
      <div role="group" aria-label="Filter clients" className="mb-5 flex flex-wrap gap-2">
        {([{id:"all",label:"All clients"},{id:"due",label:"Reports due"},{id:"automation",label:"Report automation active"},{id:"issues",label:"Connection issues"}] as const).map(item => <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => { setFilter(item.id); setPage(1); }} className={`nre-client-filter inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-accent ${filter === item.id ? "border-dash-accent bg-dash-accent text-white" : "border-dash-border bg-dash-card text-dash-ink hover:border-dash-accent"}`}>{item.label}<span className="rounded-full bg-current/10 px-2 text-xs">{clients.filter(client => matchesClientFilter(client,item.id)).length}</span></button>)}
      </div>
      {search.trim() ? (
        <p className="mb-4 text-[14px] text-dash-ink-secondary">
          {filtered.length} of {totalCount} client{totalCount === 1 ? "" : "s"} match &ldquo;{search.trim()}&rdquo;
        </p>
      ) : null}

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-dash-border bg-dash-card/40 p-10 text-center">
          <p className="text-[16px] text-dash-ink-secondary">No clients match your search or filter.</p>
          <button
            type="button"
            onClick={() => { setSearch(""); setFilter("all"); setPage(1); }}
            className="mt-3 text-[15px] font-medium text-dash-accent underline hover:no-underline"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {paginated.map((client) => (
              <ClientCard key={client.id} client={client} slug={slugs.get(client.id)!} scheduling={scheduling} />
            ))}
          </div>
          {filtered.length > 0 ? (
            <Pagination page={page} totalPages={totalPages} totalCount={filtered.length} onPageChange={page => { setPage(page); }} />
          ) : null}
        </>
      )}
    </div>
  );
}
