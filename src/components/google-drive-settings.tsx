"use client";
import { announceConnectionChange } from "./connection-workflow";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const CONNECT_ERROR_MESSAGES: Record<string, string> = {
  access_denied:
    "Google Drive access wasn’t approved. Try again, or contact support if Google blocks the connection.",
  invalid_state:
    "That connection attempt expired or was invalid. Please try again.",
  missing_code: "Google didn't return an authorization code. Please try again.",
  no_refresh_token:
    "Google didn't grant long-lived access. Please try connecting again.",
  connection_failed:
    "Something went wrong connecting to Google Drive. Please try again.",
};

/**
 * The entire Google Drive account settings section: connect, or connected +
 * disconnect. No folder configuration lives here at all — where a report
 * gets saved is chosen per report, on the download screen's "Save to Google
 * Drive" button (see report-upload-wizard.tsx).
 */
export function GoogleDriveSettings(props: Parameters<typeof GoogleDriveSettingsContent>[0]) {
 return <GoogleDriveSettingsContent key={JSON.stringify([props.initialConnectedEmail])} {...props}/>;
}
function GoogleDriveSettingsContent({
  initialConnectedEmail,
  justConnected,
  connectError,
}: {
  initialConnectedEmail: string | null;
  /** True immediately after a successful OAuth round trip (query param on this exact page load, not client state) — a fresh page load, so no stale-props risk. */
  justConnected: boolean;
  /** Error code from a failed OAuth round trip, same one-time-query-param basis as justConnected. */
  connectError: string | null;
}) {
  const router = useRouter();
  const [connectedEmail, setConnectedEmail] = useState(initialConnectedEmail);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState("");

  // Drop ?google_drive_connected=1 / ?google_drive_error=... from the URL
  // once shown, so a later manual refresh of this page doesn't re-show a
  // one-time connection result as if it just happened again.
  useEffect(() => {
    if (justConnected || connectError) {
      router.replace("/account", { scroll: false });
    }
    // Only ever needs to run once, right after this page loads with those params set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDisconnect() {
    setDisconnecting(true);
    setError("");
    try {
      const response = await fetch("/api/google-drive/disconnect", {
        method: "POST",
      });
      if (!response.ok)
        throw Error("Could not disconnect Google Drive. Please try again.");
      announceConnectionChange();
      setConnectedEmail(null);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not disconnect Google Drive. Please try again.",
      );
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div className="space-y-4">
      {connectedEmail ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-800 bg-emerald-950/30 p-3">
          <p className="min-w-0 flex-1 break-words text-sm font-semibold text-emerald-300">
            Connected: {connectedEmail} <span aria-hidden="true">✓</span>
          </p>
          <button
            type="button"
            onClick={handleDisconnect}
            disabled={disconnecting}
            className="nre-meta-profile-action shrink-0 disabled:opacity-50"
          >
            {disconnecting ? "Disconnecting…" : "Disconnect"}
          </button>
        </div>
      ) : (
        <div className="space-y-2 rounded-md border border-dash-border bg-dash-bg p-3">
          <p className="text-[13px] text-dash-ink-secondary">
            You can connect any Google account — it does not have to be the same
            account you use to log into NextReport.
          </p>
          <a
            href="/api/google-drive/connect"
            className="inline-flex min-h-11 items-center justify-center text-center rounded-md nre-account-primary bg-dash-accent px-3 py-1.5 text-[13px] font-medium hover:bg-dash-accent-hover"
           target="_blank" rel="noopener noreferrer" title="Opens in a new tab">
            Connect Google Drive
          </a>
        </div>
      )}

      {connectedEmail && (
        <div className="border-t border-dash-border pt-4">
          <Link
            href="/clients"
            className="nre-account-primary inline-flex min-h-11 items-center justify-center rounded-lg bg-dash-accent px-3 py-2 text-sm font-semibold text-white hover:bg-dash-accent-hover"
          >
            Use another Drive for a client →
          </Link>
          <p className="mt-2 text-xs text-dash-ink-secondary">
            Choose a client, then connect its Drive in Client settings.
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-dash-error">
          {error}
        </p>
      )}
      {justConnected && connectedEmail && !connectError && (
        <p role="status" className="text-sm text-dash-success">
          Google Drive connected.
        </p>
      )}
      {connectError && (
        <p role="alert" className="text-sm text-dash-error">
          {CONNECT_ERROR_MESSAGES[connectError] ??
            "Something went wrong connecting Google Drive. Please try again."}
        </p>
      )}
    </div>
  );
}
