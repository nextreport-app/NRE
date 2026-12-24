"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import type { LibraryFilters, LibraryReport } from "@/lib/report-library/model";
import { ReportLibraryRow } from "./report-library-row";
import { observeHistoryExpansion } from "./report-history-expansion";

type Cursor = { id: string; createdAt: string };

export function ReportClientHistory({ clientId, latest, count, filters, back }: {
  clientId: string;
  latest: Cursor;
  count: number;
  filters: LibraryFilters;
  back: string;
}) {
  const [rows, setRows] = useState<LibraryReport[]>([]);
  const [cursor, setCursor] = useState<Cursor>(latest);
  const [loaded, setLoaded] = useState(count === 0);
  const [more, setMore] = useState(count > 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const panel = useRef<HTMLDetailsElement>(null);
  const pending = useRef<AbortController | null>(null);

  async function load() {
    if (pending.current || !more) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setError("");
    try {
      const query = new URLSearchParams({
        before: cursor.createdAt,
        beforeId: cursor.id,
        ...Object.fromEntries(Object.entries(filters).filter(([, v]) => !!v)),
      });
      const response = await fetchWithTimeout(
        `/api/clients/${encodeURIComponent(clientId)}/report-history?${query}`,
        { cache: "no-store", signal: request.signal },
      );
      const data = await response.json();
      if (request.signal.aborted) return;
      if (!response.ok) throw Error(data.error ?? "Could not load report history.");
      setRows(old => {
        const ids = new Set(old.map(r => r.id));
        return [...old, ...data.reports.filter((r: LibraryReport) => !ids.has(r.id))];
      });
      setMore(!!data.nextCursor);
      if (data.nextCursor) setCursor(data.nextCursor);
      setLoaded(true);
    } catch (e) {
      if (!request.signal.aborted) setError(requestErrorMessage(e, "Could not load history."));
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  const loadFirstPage = useEffectEvent(() => {
    if (!loaded) void load();
  });
  useEffect(() => {
    if (!panel.current) return;
    const unsubscribe = observeHistoryExpansion(panel.current, () => loadFirstPage());
    return () => {
      unsubscribe();
      pending.current?.abort();
      pending.current = null;
    };
  }, []);

  return (
    <details ref={panel} className="nre-client-report-history">
      <summary>
        Report history ({count})
        <span aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </summary>
      <div className="nre-client-report-history-body">
        {rows.map(report => <ReportLibraryRow key={report.id} report={report} back={back} />)}
        {!busy && !error && loaded && !rows.length && (
          <p className="p-4 text-sm text-dash-ink-secondary">No older reports match these filters.</p>
        )}
        {busy && <p role="status" className="p-4 text-sm">Loading report history…</p>}
        {error && <p role="alert" className="p-4 text-sm text-red-600">{error}</p>}
        {!busy && (error || loaded && more) && (
          <button type="button" className="nre-report-action-secondary m-4" onClick={() => void load()}>
            {error ? "Try again" : "Load older reports"}
          </button>
        )}
      </div>
    </details>
  );
}
