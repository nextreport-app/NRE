// Loaded only by the Node server. A monitoring failure must not prevent startup.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  try {
    const { startResponseMonitoring } = await import("./lib/rum/node");
    startResponseMonitoring();
  } catch {
    console.warn("[site performance] server timing unavailable");
  }
}
