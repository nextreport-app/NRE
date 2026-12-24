"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";

export function SwitchAccountButton({ keepReset = false }: { keepReset?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function switchAccount() {
    setBusy(true);
    setFailed(false);
    try {
      // Keep the public origin behind a proxy and leave any consumed link behind.
      await signOut({ redirect: false, redirectTo: "/login" });
      const email = keepReset && new URLSearchParams(window.location.search).get("email");
      window.location.replace(email ? `/login?reset=1&email=${encodeURIComponent(email)}` : "/login");
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={switchAccount}
        className="w-full rounded-md bg-accent px-3 py-2.5 text-sm font-semibold text-navy hover:bg-accent-hover disabled:opacity-60"
      >
        {busy ? "Signing out…" : "Sign out and use another account"}
      </button>
      {failed && <p role="alert" className="mt-3 text-sm text-dash-error">Could not sign out. Try again or use a private window.</p>}
    </>
  );
}
