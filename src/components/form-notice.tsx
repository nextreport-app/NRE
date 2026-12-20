import type { ReactNode } from "react";

/** Shared form feedback with explicit, theme-aware foreground/background colors. */
export function FormNotice({ children, tone = "success" }: {
  children: ReactNode;
  tone?: "success" | "error";
}) {
  return (
    <div className={`nre-form-notice nre-form-notice--${tone}`} role={tone === "error" ? "alert" : "status"} aria-atomic="true">
      {children}
    </div>
  );
}
