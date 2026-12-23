"use client";

const loaders = {
  2: () => import("./steps/campaigns-step"),
  3: () => import("./steps/metrics-step"),
  4: () => import("./steps/generate-step"),
};
const pending = new Map<number, Promise<void>>();

/** Overlap the next screen's code download with the current action, rather than waiting until it finishes. */
export function preloadWizardStep(step: keyof typeof loaders): void {
  if (typeof window === "undefined" || pending.has(step)) return;
  const request = loaders[step]().then(() => {}).catch(() => { pending.delete(step); });
  pending.set(step, request);
}
