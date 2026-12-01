"use client";
import { useEffect, useLayoutEffect } from "react";
import { readSiteThemePreference, resolveSiteTheme, SITE_THEME_BOOT_SCRIPT } from "@/lib/site-theme";
/** Root-layout failure must work without Providers or global styles. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  useLayoutEffect(() => {
    const apply = () => {
      let mode: "light" | "dark" | "system" = "light";
      try { mode = readSiteThemePreference(window.localStorage); } catch { /* default light */ }
      const resolved = resolveSiteTheme(mode);
      document.documentElement.dataset.siteTheme = resolved;
      document.documentElement.style.colorScheme = resolved;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolved === "light" ? "#f8fbff" : "#101217");
    };
    apply();
    const media = window.matchMedia?.("(prefers-color-scheme: light)");
    media?.addEventListener("change", apply);
    return () => media?.removeEventListener("change", apply);
  }, []);
  return <html lang="en" data-site-theme="light" suppressHydrationWarning><head>
    <meta name="theme-color" content="#f8fbff" />
    <script dangerouslySetInnerHTML={{ __html: SITE_THEME_BOOT_SCRIPT }}/>
    <style>{`:root{--fatal-bg:#f8fbff;--fatal-ink:#142d4e;--fatal-muted:#31465f;--fatal-accent:#1769d2;--fatal-action-ink:#fff}html[data-site-theme="dark"]{--fatal-bg:#101217;--fatal-ink:#eff0f5;--fatal-muted:#adb3c0;--fatal-accent:#f5b45a;--fatal-action-ink:#0d1b2e}body{box-sizing:border-box}button:focus-visible{outline:2px solid var(--fatal-accent);outline-offset:3px}`}</style>
  </head><body style={{ margin:0,minHeight:"100vh",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:"1rem",background:"var(--fatal-bg)",color:"var(--fatal-ink)",fontFamily:"Arial,Helvetica,sans-serif",textAlign:"center",padding:"2rem" }}>
    <h1 style={{fontSize:"1.25rem",fontWeight:600,margin:0}}>Something went wrong</h1>
    <p style={{maxWidth:400,color:"var(--fatal-muted)",fontSize:".875rem",margin:0}}>NextReport hit an unexpected error. Please refresh the page.</p>
    {error.digest && <p style={{fontSize:".75rem",color:"var(--fatal-muted)",margin:0}}>Error reference: <span style={{fontFamily:"monospace"}}>{error.digest}</span></p>}
    <button onClick={reset} style={{background:"var(--fatal-accent)",color:"var(--fatal-action-ink)",padding:".75rem 1rem",minHeight:44,borderRadius:".5rem",fontSize:".875rem",fontWeight:600,border:"none",cursor:"pointer"}}>Try again</button>
  </body></html>;
}
