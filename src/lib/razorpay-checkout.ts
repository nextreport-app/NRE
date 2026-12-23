/** Only cache work in progress: a failed SDK download must remain retryable. */
const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
export const CHECKOUT_LOAD_TIMEOUT_MS = 15_000;
let pending: Promise<boolean> | null = null;
const failedScripts = new WeakSet<HTMLScriptElement>();

export function loadRazorpayCheckout(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (pending) return pending;

  pending = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${CHECKOUT_SRC}"]`);
    const reuse = existing && !failedScripts.has(existing);
    const script = reuse ? existing : document.createElement("script");
    let settled = false;
    const finish = (ready: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
      if (!ready) {
        failedScripts.add(script);
        if (!reuse) script.remove();
      }
      resolve(ready);
    };
    const onLoad = () => finish(typeof window.Razorpay === "function");
    const onError = () => finish(false);
    const timer = setTimeout(onError, CHECKOUT_LOAD_TIMEOUT_MS);
    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);
    if (!reuse) {
      script.src = CHECKOUT_SRC;
      script.async = true;
      try { document.body.appendChild(script); } catch { finish(false); }
    }
  }).then((ready) => {
    pending = null;
    return ready;
  });
  return pending;
}
