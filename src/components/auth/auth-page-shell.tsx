import { BrandWordmark } from "@/components/brand-wordmark";
import Link from "@/components/intent-link";
import type { ReactNode } from "react";

export function AuthPageShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[420px] flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center">
        <Link href="/" prefetch={false} className="inline-flex items-center justify-center gap-2">
          <BrandWordmark className="h-8 w-auto text-ink" />
        </Link>
        <h1 className="mt-5 text-xl font-semibold text-ink">{title}</h1>
        <p className="mt-1.5 text-sm text-ink-muted">{subtitle}</p>
      </div>

      <div className="rounded-xl border border-navy-border bg-navy-panel/80 p-6 shadow-sm backdrop-blur-sm">{children}</div>

      {footer ? <div className="mt-6">{footer}</div> : null}

      <p className="mt-8 text-center text-xs leading-relaxed text-ink-muted">
        <Link href="/" prefetch={false} className="hover:text-ink-secondary hover:underline">
          ← Back to home
        </Link>
        <span aria-hidden="true" className="mx-2 text-navy-border">·</span>
        <Link href="/privacy" prefetch={false} className="hover:text-ink-secondary hover:underline">
          Privacy
        </Link>
        <span aria-hidden="true" className="mx-2 text-navy-border">·</span>
        <Link href="/terms" prefetch={false} className="hover:text-ink-secondary hover:underline">
          Terms
        </Link>
        <span aria-hidden="true" className="mx-2 text-navy-border">·</span>
        <Link href="/contact" prefetch={false} className="hover:text-ink-secondary hover:underline">
          Support
        </Link>
      </p>
    </main>
  );
}

/** Reserve the form's viewport while URL-dependent fields hydrate. */
export function AuthPageLoading() {
  return (
    <main className="flex min-h-screen w-full items-center justify-center px-4 text-sm text-ink-muted">
      <span role="status">Loading…</span>
    </main>
  );
}

export const authInputClassName =
  "w-full rounded-md border border-navy-border bg-navy px-3 py-2 text-sm text-ink outline-none focus:border-accent autofill:shadow-[inset_0_0_0_1000px_var(--nre-site-canvas)] autofill:[-webkit-text-fill-color:var(--nre-site-ink)] autofill:caret-ink";

export function AuthFieldLabel({ htmlFor, children, action }: { htmlFor: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-1 flex items-center justify-between gap-2">
      <label htmlFor={htmlFor} className="text-sm text-ink-secondary">
        {children}
      </label>
      {action}
    </div>
  );
}
