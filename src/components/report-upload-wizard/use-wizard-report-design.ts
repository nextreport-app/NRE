"use client";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReportDesignSelection } from "@/lib/nre/report-design-selection";
type DesignView = { client: { template: "DARK" | "LIGHT"; agencyTemplateId: string | null }; templates: { id: string; name: string; baseVariant: "DARK" | "LIGHT" }[] };

export function resolveWizardDesign(
  selection: ReportDesignSelection | null,
  client: DesignView["client"],
): ReportDesignSelection {
  // An automation, restored draft or manual choice takes precedence on refresh.
  if (selection) return selection;
  return client.agencyTemplateId
    ? { kind: "agency", id: client.agencyTemplateId }
    : { kind: "builtin", variant: client.template };
}

export function useWizardReportDesign(clientId: string, initial?: ReportDesignSelection) {
  const [view, setView] = useState<DesignView | null>(null);
  const [selection, setSelection] = useState<ReportDesignSelection | null>(initial ?? null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const alive = useRef(false);
  const request = useRef(0);
  const activeClient = useRef(clientId);
  const refresh = useCallback(async () => {
    const token = ++request.current;
    if (activeClient.current !== clientId) {
      activeClient.current = clientId; setView(null); setSelection(null);
    }
    setLoading(true);
    try {
      const response = await fetchWithTimeout(`/api/clients/${encodeURIComponent(clientId)}/design`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Report templates could not load.");
      if (!data.client || !["DARK", "LIGHT"].includes(data.client.template) || !Array.isArray(data.templates)) throw Error("Report templates could not load. Please retry.");
      if (!alive.current || token !== request.current) return;
      setView(data); setError("");
      setSelection(current => resolveWizardDesign(current, data.client));
    } catch (e) { if (alive.current && token === request.current) setError(requestErrorMessage(e, "Report templates could not load.")); }
    finally { if (alive.current && token === request.current) setLoading(false); }
  }, [clientId]);
  const cancel = useCallback(() => { alive.current = false; ++request.current; }, []);
  useEffect(() => {
    alive.current = true;
    queueMicrotask(() => { if (alive.current) void refresh(); });
    const focus = () => void refresh();
    window.addEventListener("focus", focus);
    return () => { cancel(); window.removeEventListener("focus", focus); };
  }, [refresh, cancel]);
  function choose(next: ReportDesignSelection) { setSelection(next); }
  const valid = !!view && !!selection && (selection.kind === "builtin" || view.templates.some(t => t.id === selection.id));
  return { selection, templates: view?.templates ?? [], ready: valid, loaded: !!view, error, loading, refresh, choose };
}
