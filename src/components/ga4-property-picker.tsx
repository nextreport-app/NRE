"use client";
import { fetchWithTimeout } from "@/lib/browser-request";
import { announceConnectionChange } from "./connection-workflow";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/toast";

interface Ga4PropertyOption {
  propertyId: string;
  displayName: string;
  accountName?: string;
}

/**
 * Client Manage page — link one GA4 property for Website Traffic reports.
 */
export function Ga4PropertyPicker(props: Parameters<typeof Ga4PropertyPickerContent>[0]) { return <Ga4PropertyPickerContent key={JSON.stringify([props.clientId, props.initialPropertyId, props.connectedEmail, props.ga4Connected])} {...props}/>; }
function Ga4PropertyPickerContent({
  clientId,
  initialPropertyId,
  initialPropertyName,
  ga4Connected,
  connectedEmail,
  embedded = false,
}: {
  clientId: string;
  initialPropertyId: string | null;
  initialPropertyName: string | null;
  ga4Connected: boolean;
  connectedEmail?: string | null;
  embedded?: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [propertyId, setPropertyId] = useState(initialPropertyId ?? "");
  const [savedProperty, setSavedProperty] = useState({ id: initialPropertyId ?? "", name: initialPropertyName ?? "" });
  const [properties, setProperties] = useState<Ga4PropertyOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!ga4Connected) return;
    setLoading(true);
    setLoaded(false);
    setProperties([]);
    setPropertyId(savedProperty.id);
    setError(null);
    try {
      const res = await fetchWithTimeout(`/api/clients/${clientId}/ga4-property`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not load properties");
      if (!Array.isArray(data.properties)) throw new Error("Could not load properties. Please retry.");
      setProperties(data.properties);
      setLoaded(true);
      const saved = { id: data.linkedPropertyId ?? "", name: data.linkedPropertyName ?? "" };
      setSavedProperty(saved);
      setPropertyId(saved.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load properties",
      );
    } finally {
      setLoading(false);
    }
  }, [clientId, ga4Connected, savedProperty.id]);

  async function handleSave() {
    if (propertyId === savedProperty.id || saving || loading) return;
    if (!propertyId) {
      setError("Select a GA4 property first.");
      return;
    }
    const selected = properties.find((p) => p.propertyId === propertyId);
    const name = selected?.displayName ?? propertyId;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/ga4-property`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId, propertyName: name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save property");
      setSavedProperty({ id: data.propertyId ?? propertyId, name: data.propertyName ?? name });
      showToast("GA4 property linked");
      announceConnectionChange();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save property");
    } finally {
      setSaving(false);
    }
  }

  async function handleClear() {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/clients/${clientId}/ga4-property`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Could not unlink property.");
      setPropertyId("");
      setSavedProperty({ id: "", name: "" });
      showToast("GA4 property unlinked");
      announceConnectionChange();
      router.refresh();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not unlink property.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (!ga4Connected && embedded) return <p className="text-sm text-dash-ink-secondary">Connect a login above to choose this client’s GA4 property.</p>;

  if (!ga4Connected) {
    return (
      <div className="space-y-3">
        <p className="text-[15px] text-dash-ink-secondary">
          Connect the Google login that can access this client’s GA4 property.
        </p>
        <Link
          href={`/api/ga4/connect?clientId=${encodeURIComponent(clientId)}`}
          className="inline-flex rounded-md nre-account-primary bg-dash-accent px-4 py-2 text-[13px] font-semibold hover:bg-dash-accent-hover"
         target="_blank" rel="noopener noreferrer" title="Opens in a new tab">
          Connect Google Analytics
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-[15px] text-dash-ink-secondary">
        {savedProperty.id ? "Your website property is saved. Choose another property only if you want to change it." : "Link the website property that belongs to this client."}
      </p>
      {!embedded && connectedEmail && <p className="text-xs text-dash-ink-secondary">Google login: {connectedEmail}</p>}
      {savedProperty.id ? (
        <p className="nre-client-linked text-[13px] text-dash-ink">
          Linked: <span className="font-medium">{savedProperty.name || "GA4 property"}</span>
          <span className="text-dash-ink-muted"> · ID {savedProperty.id}</span>
        </p>
      ) : null}
      <button
        type="button"
        disabled={loading || saving}
        onClick={() => void load()}
        className="min-h-11 rounded-md border border-dash-border px-3 py-2 text-sm disabled:opacity-50"
      >
        {loading ? "Loading…" : "Load GA4 properties"}
      </button>
      {loading ? (
        <p className="text-[13px] text-dash-ink-secondary">
          Loading GA4 properties…
        </p>
      ) : loaded && properties.length === 0 ? (
        <p className="text-[13px] text-dash-ink-secondary">
          No GA4 properties found under this login. Choose a different login to try another account.
        </p>
      ) : properties.length > 0 ? (
        <select
          aria-label="GA4 property"
          disabled={loading || saving}
          value={propertyId}
          onChange={(e) => setPropertyId(e.target.value)}
          className="w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2.5 text-[14px] text-dash-ink"
        >
          <option value="">Select GA4 property…</option>
          {properties.map((p) => (
            <option key={p.propertyId} value={p.propertyId}>
              {p.displayName}
              {p.accountName ? ` · ${p.accountName}` : ""} · {p.propertyId}
            </option>
          ))}
        </select>
      ) : null}
      {error ? <p role="alert" className="text-[13px] text-dash-error">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        {propertyId !== savedProperty.id && !!propertyId && <button
          type="button"
          onClick={() => void handleSave()}
          disabled={
            saving ||
            !propertyId ||
            !properties.some((p) => p.propertyId === propertyId)
          }
          className="min-h-11 rounded-md nre-account-primary bg-dash-accent px-4 py-2 text-[13px] font-semibold hover:bg-dash-accent-hover disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save property"}
        </button>}
        {savedProperty.id ? (
          <button
            type="button"
            onClick={() => void handleClear()}
            disabled={saving || loading}
            className="min-h-11 rounded-md border border-dash-border px-4 py-2 text-[13px] text-dash-ink-secondary hover:bg-dash-card disabled:opacity-50"
          >
            Unlink
          </button>
        ) : null}
        {!embedded && <Link
          href={`/api/ga4/connect?clientId=${encodeURIComponent(clientId)}`}
          className="self-center text-[12px] text-dash-ink-secondary underline"
         target="_blank" rel="noopener noreferrer" title="Opens in a new tab">
          Choose different login
        </Link>}
      </div>
    </div>
  );
}
