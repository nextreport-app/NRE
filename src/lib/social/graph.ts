import { createHmac } from "node:crypto";
import { ServiceError } from "../service-error";
export type SocialGraphFailure =
  "expired" | "permission" | "unsupported" | "rate" | "network";
export class SocialGraphError extends ServiceError {
  constructor(public kind: SocialGraphFailure) {
    super(
      kind === "expired"
        ? "Reconnect Facebook & Instagram to renew access."
        : kind === "permission"
          ? "Meta did not allow access to this data. Reconnect and allow the requested Page insights permissions."
          : kind === "rate"
            ? "Meta is limiting requests. Wait a minute and retry."
            : kind === "unsupported"
              ? "This metric is unavailable for this account or content."
              : "Social data could not load. Please retry.",
      kind === "expired"
        ? 401
        : kind === "permission"
          ? 403
          : kind === "rate"
            ? 429
            : 502,
      kind === "rate" ? 60 : undefined,
    );
  }
}
export function socialConfigured() {
  return (
    !!process.env.SOCIAL_META_APP_ID?.trim() &&
    !!process.env.SOCIAL_META_APP_SECRET?.trim()
  );
}
export function socialApp() {
  const id = process.env.SOCIAL_META_APP_ID?.trim(),
    secret = process.env.SOCIAL_META_APP_SECRET?.trim();
  if (!id || !secret)
    throw new ServiceError(
      "Social connections are being set up. Please contact support.",
      503,
    );
  return { id, secret };
}
export function socialGraphBase() {
  const version = process.env.SOCIAL_META_API_VERSION?.trim() || "v26.0";
  if (!/^v\d+\.\d+$/.test(version))
    throw new ServiceError("Social API configuration is invalid.", 503);
  return `https://graph.facebook.com/${version}`;
}
export async function socialGraph(
  path: string,
  params: Record<string, string>,
  token?: string,
): Promise<Record<string, unknown>> {
  if (
    !/^(?:me(?:\/accounts|\/permissions|\/assigned_pages|\/businesses)?|debug_token|oauth\/access_token|\d+(?:_\d+)?(?:\/(?:insights|published_posts|media|stories|owned_pages|client_pages))?)$/.test(
      path,
    )
  )
    throw new ServiceError("Choose a valid social resource.");
  const url = new URL(`${socialGraphBase()}/${path}`);
  for (const [key, value] of Object.entries(params))
    url.searchParams.set(key, value);
  if (token)
    url.searchParams.set(
      "appsecret_proof",
      createHmac("sha256", socialApp().secret).update(token).digest("hex"),
    );
  let response: Response;
  try {
    response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(18000),
      redirect: "error",
    });
  } catch {
    throw new SocialGraphError("network");
  }
  const raw = await response.json().catch(() => null);
  if (!response.ok || !raw || raw.error) {
    const code = raw?.error?.code;
    throw new SocialGraphError(
      code === 190
        ? "expired"
        : [10, 200].includes(code)
          ? "permission"
          : response.status === 429 || [4, 17, 32, 613].includes(code)
            ? "rate"
            : code === 100
              ? "unsupported"
              : "network",
    );
  }
  return raw;
}
export function safeSocialUrl(
  value: unknown,
  kind: "image" | "permalink",
): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      (url.hash && /(access_token|appsecret_proof)=/i.test(url.hash)) ||
      [...url.searchParams.keys()].some((key) =>
        ["access_token", "appsecret_proof"].includes(key.toLowerCase()),
      )
    )
      return null;
    const hosts =
      kind === "image"
        ? ["fbcdn.net", "cdninstagram.com", "fbsbx.com"]
        : ["facebook.com", "instagram.com", "fb.watch"];
    if (
      !hosts.some(
        (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
      )
    )
      return null;
    return url.href.slice(0, 4000);
  } catch {
    return null;
  }
}
export function text(value: unknown, max = 3000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
