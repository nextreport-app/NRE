/* eslint-disable @next/next/no-html-link-for-pages -- Client switching intentionally loads a fresh document so the completed wizard cannot survive navigation. */
"use client";
import type { MouseEvent } from "react";

/** Return to My Clients with a fresh document, preserving the wizard leave guard. */
export function WizardChangeClient({ changeClientLabel, onChangeClientClick }: {
  changeClientLabel: string;
  onChangeClientClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return <a href="/clients" onClick={onChangeClientClick}
    className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 py-2 text-xs font-medium text-dash-ink-secondary hover:bg-dash-bg hover:text-dash-ink focus-visible:outline-2 focus-visible:outline-dash-accent">
    {changeClientLabel}
  </a>;
}
