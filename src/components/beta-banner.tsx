"use client";

import { useState } from "react";
import { ANNOUNCEMENT_DISMISSED_KEY } from "@/lib/site-theme";

// The initial theme script hides dismissed banners before layout.
export function BetaBanner() {
  const [clickDismissed, setClickDismissed] = useState(false);

  if (clickDismissed) return null;

  function handleDismiss() {
    try {
      localStorage.setItem(ANNOUNCEMENT_DISMISSED_KEY, "1");
      document.documentElement.dataset.announcementDismissed = "true";
    } catch {
      // Dismiss for this visit even when storage is blocked.
    }
    setClickDismissed(true);
  }

  return (
    <div
      role="status"
      className="nre-announcement flex items-center justify-center gap-2 px-3 py-1.5 sm:gap-3 sm:px-4 sm:py-2"
    >
      <p className="min-w-0 flex-1 text-center text-[11px] font-medium leading-snug sm:text-[13px]">
        Meta Ads reports via API or CSV · 7-day free trial · No card required
      </p>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss beta announcement"
        className="shrink-0 text-sm font-bold leading-none hover:opacity-70 sm:text-[16px]"
      >
        ×
      </button>
    </div>
  );
}
