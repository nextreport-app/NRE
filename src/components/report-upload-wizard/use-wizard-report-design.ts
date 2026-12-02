"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReportDesignSelection } from "@/lib/nre/report-design-selection";
type DesignView = { client: { template: "DARK" | "LIGHT"; agencyTemplateId: string | null }; templates: { id: string; name: string; baseVariant: "DARK" | "LIGHT" }[] };
export function useWizardReportDesign(clientId: string, initial?: ReportDesignSelection) {
  const [view, setView] = useState<DesignView | null>(null);
  const [selection, setSelection] = useState<ReportDesignSelection | null>(initial ?? null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const initialized = useRef(!!initial);
  const alive = useRef(false);
  const request = useRef(0);
  const activeClient = useRef(clientId);
  const refresh = useCallback(async () => {
    const token = ++request.current;
    if (activeClient.current !== clientId) {
      activeClient.current = clientId; initialized.current = false; setView(null); setSelection(null);
    }
    setLoading(true);
    try {
      const response = await fetch(`/api/clients/${encodeURIComponent(clientId)}/design`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Report templates could not load.");
      if (!data.client || !["DARK", "LIGHT"].includes(data.client.template) || !Array.isArray(data.templates)) throw Error("Report templates could not load. Please retry.");
      if (!alive.current || token !== request.current) return;
      setView(data); setError("");
      if (!initialized.current) {
        initialized.current = true;
        setSelection(data.client.agencyTemplateId ? { kind: "agency", id: data.client.agencyTemplateId } : { kind: "builtin", variant: data.client.template });
      }
    } catch (e) { if (alive.current && token === request.current) setError(e instanceof Error ? e.message : "Report templates could not load."); }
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
  function choose(next: ReportDesignSelection) { initialized.current = true; setSelection(next); }
  const valid = !!view && !!selection && (selection.kind === "builtin" || view.templates.some(t => t.id === selection.id));
  return { selection, templates: view?.templates ?? [], ready: valid, loaded: !!view, error, loading, refresh, choose };
}
