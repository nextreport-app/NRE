"use client";
import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";

/** Dashboard changes start at the page heading; explicit alert destinations keep their anchors. */
export function PerformanceScrollReset() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (window.location.hash || params.has("section")) return;
    // Run after the router's own scroll handling, which can preserve a visible
    // page's previous offset rather than move it to the heading.
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);
  return null;
}
