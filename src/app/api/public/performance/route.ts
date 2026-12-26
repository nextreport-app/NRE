import { appBaseUrl } from "@/lib/app-base-url";
import { parseSample } from "@/lib/rum/histograms";
import { recordBrowser } from "@/lib/rum/store";
import { enforceRateLimit, requestAddress } from "@/lib/usage-rate-limit";

const limit = 512;
const empty = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

async function boundedJson(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const data = new Uint8Array(limit);
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > limit) {
      void reader.cancel().catch(() => {});
      return null;
    }
    data.set(value, size);
    size += value.length;
  }
  return JSON.parse(new TextDecoder().decode(data.subarray(0, size)));
}

export async function POST(request: Request) {
  const h = request.headers;
  if (h.get("origin") !== appBaseUrl() || (h.has("sec-fetch-site") && h.get("sec-fetch-site") !== "same-origin")
      || h.get("sec-gpc") === "1" || h.get("dnt") === "1") return empty(403);
  if (h.get("content-type")?.split(";")[0].trim() !== "application/json") return empty(415);
  if (Number(h.get("content-length")) > limit) return empty(413);
  const sample = parseSample(await boundedJson(request).catch(() => null));
  if (!sample) return empty(400);
  const throttled = await enforceRateLimit("site-timings", requestAddress(request), 120, 60);
  if (throttled) return throttled;
  try {
    await recordBrowser(sample);
    return empty(204);
  } catch {
    return empty(503);
  }
}
