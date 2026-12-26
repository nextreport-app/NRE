"use client";

import { startTransition, useEffect, useRef, useState } from "react";

export function useNearViewport<T extends HTMLElement>() {
  const region = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  // Prepare off-screen details once, ahead of scrolling or printing.
  useEffect(() => {
    if (visible || !region.current) return;
    const show = () => setVisible(true);
    if (typeof IntersectionObserver === "undefined") {
      const frame = requestAnimationFrame(show);
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) startTransition(show);
    }, { rootMargin: "600px 0px" });
    observer.observe(region.current);
    window.addEventListener("beforeprint", show);
    return () => {
      observer.disconnect();
      window.removeEventListener("beforeprint", show);
    };
  }, [visible]);
  return { region, visible, reveal: () => setVisible(true) };
}
