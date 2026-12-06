"use client";
import { announceConnectionChange } from "./connection-workflow";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PlatformBetaNotice } from "@/components/platform-beta-badge";

const CONNECT_ERROR_MESSAGES: Record<string, string> = {
  access_denied:
    "Google authorisation was cancelled — your Google Ads account was not connected.",
  invalid_state:
    "That connection attempt expired or was invalid. Please try again.",
  missing_code:
    "Google did not return an authorisation code. Please try again.",
  connection_failed:
    "Something went wrong connecting to Google Ads. Please try again.",
  not_configured: "Google Ads connections are not available yet.",
  no_refresh_token:
    "Google did not return a refresh token. Try again and choose Allow on the consent screen.",
};

interface CustomerRow {
  id: string;
  resourceName: string;
}

/**
 * Account settings — Connect Google Ads (read-only adwords scope).
 * Reviewers can verify API access via ListAccessibleCustomers.
 */
export function GoogleAdsSettings(props: Parameters<typeof GoogleAdsSettingsContent>[0]) {
 return <GoogleAdsSettingsContent key={JSON.stringify([props.initialConnected, props.initialConnectedEmail])} {...props}/>;
}
function GoogleAdsSettingsContent({
  initialConnectedEmail,
  initialConnected,
  justConnected,
  connectError,
  googleAdsConfigured,
}: {
  initialConnectedEmail: string | null;
  /** True when User.googleAdsRefreshToken is set — email may be null (adwords-only scope). */
  initialConnected: boolean;
  justConnected: boolean;
  connectError: string | null;
  googleAdsConfigured: boolean;
}) {
  const router = useRouter();
  const [connected, setConnected] = useState(
    initialConnected || (justConnected && !connectError),
  );
  const [connectedEmail, setConnectedEmail] = useState(initialConnectedEmail);
  const [disconnecting, setDisconnecting] = useState(false);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [customers, setCustomers] = useState<CustomerRow[] | null>(null);
  const [customersError, setCustomersError] = useState<string | null>(null);

  useEffect(() => {
    if (justConnected || connectError) {
      router.replace("/account#google-ads", { scroll: false });
      if (justConnected && !connectError) {
        router.refresh();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDisconnect() {
    setDisconnecting(true);
    setCustomersError(null);
    try {
      const response = await fetch("/api/google-ads/disconnect", {
        method: "POST",
      });
      if (!response.ok)
        throw Error("Could not disconnect Google Ads. Please try again.");
      announceConnectionChange();
      setConnected(false);
      setConnectedEmail(null);
      setCustomers(null);
    } catch (e) {
      setCustomersError(
        e instanceof Error
          ? e.message
          : "Could not disconnect Google Ads. Please try again.",
      );
    } finally {
      setDisconnecting(false);
    }
  }

  async function handleVerifyAccess() {
    setLoadingCustomers(true);
    setCustomersError(null);
    try {
      const res = await fetch("/api/google-ads/customers");
      const data = (await res.json()) as {
        customers?: CustomerRow[];
        error?: string;
      };
      if (!res.ok) {
        setCustomersError(data.error ?? "Could not load Google Ads accounts");
        setCustomers(null);
        return;
      }
      setCustomers(data.customers ?? []);
    } catch {
      setCustomersError("Could not load Google Ads accounts");
      setCustomers(null);
    } finally {
      setLoadingCustomers(false);
    }
  }

  return (
    <div id="google-ads" className="scroll-mt-6 space-y-4">
      <PlatformBetaNotice platform="GOOGLE" />
      {!googleAdsConfigured && (
        <p className="text-[13px] text-amber-300">
          Google Ads connections are not available yet.
        </p>
      )}

      {connected ? (
        <div className="rounded-md border border-emerald-800 bg-emerald-950/30 p-3">
          <p className="text-sm text-emerald-300">
            Connected
            {connectedEmail ? `: ${connectedEmail}` : ""}{" "}
            <span aria-hidden="true">✓</span>
          </p>
          <p className="mt-1 text-[12px] text-emerald-200/80">
            Read-only access — NextReport can list ad accounts and fetch
            campaign metrics. It cannot create or edit ads.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleVerifyAccess}
              disabled={loadingCustomers}
              className="nre-account-primary inline-flex min-h-11 items-center justify-center rounded-lg bg-dash-accent px-3 py-2 text-sm font-semibold text-white hover:bg-dash-accent-hover disabled:opacity-50"
            >
              {loadingCustomers ? "Checking API access…" : "Verify API access"}
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={disconnecting}
              className="nre-meta-profile-action disabled:opacity-50"
            >
              {disconnecting ? "Disconnecting…" : "Disconnect"}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2 rounded-md border border-dash-border bg-dash-bg p-3">
          <p className="text-[13px] text-dash-ink-secondary">
            Connect the Google account that manages your Google Ads campaigns.
            You will be redirected to Google&apos;s consent screen to authorise
            read-only reporting access.
          </p>
          {googleAdsConfigured ? (
            <a
              href="/api/google-ads/connect"
              className="inline-flex min-h-11 items-center justify-center rounded-md nre-account-primary bg-dash-accent px-3 py-1.5 text-[13px] font-medium hover:bg-dash-accent-hover"
             target="_blank" rel="noopener noreferrer" title="Opens in a new tab">
              Connect Google Ads
            </a>
          ) : null}
        </div>
      )}

      {customers && customers.length > 0 && (
        <ul className="space-y-1 rounded-md border border-dash-border bg-dash-bg p-3 text-[13px] text-dash-ink-secondary">
          {customers.map((c) => (
            <li key={c.id}>
              <span className="text-dash-ink">Customer {c.id}</span>
            </li>
          ))}
        </ul>
      )}

      {customers && customers.length === 0 && (
        <p className="text-[13px] text-dash-ink-secondary">
          API access works, but no Google Ads customer accounts were returned
          for this Google user.
        </p>
      )}

      {customersError && (
        <p role="alert" className="text-sm text-dash-error">{customersError}</p>
      )}

      {justConnected && !connectError && (
        <p role="status" className="text-sm text-dash-success">Google Ads connected.</p>
      )}
      {connectError && (
        <p role="alert" className="text-sm text-dash-error">
          {CONNECT_ERROR_MESSAGES[connectError] ??
            "Something went wrong connecting Google Ads. Please try again."}
        </p>
      )}
    </div>
  );
}
