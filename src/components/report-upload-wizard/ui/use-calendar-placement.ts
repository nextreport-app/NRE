"use client";
import {useLayoutEffect,type RefObject} from "react";

/** A wide calendar can sit inside a narrow date-field column. Align against
 * the layout viewport, rather than either edge of that column, before paint. */
export function useCalendarPlacement(root: RefObject<HTMLElement | null>, open: boolean, id: string) {
  useLayoutEffect(() => {
    if (!open) return;
    const panel = document.getElementById(id);
    if (!panel || !root.current?.contains(panel)) return;
    const place = () => {
      panel.style.transform = "";
      const rect = panel.getBoundingClientRect();
      const left = Math.max(16, Math.min(rect.left, document.documentElement.clientWidth - rect.width - 16));
      panel.style.transform = `translateX(${left - rect.left}px)`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [root, open, id]);
}
