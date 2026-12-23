import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  encryptMetaToken,
  decryptMetaToken,
  isEncryptedMetaToken,
} from "../meta-token-storage";
import { ServiceError } from "../service-error";
import { discoverTargetPages, createPageAccessCheck } from "./page-discovery";
import { socialApp, socialGraph, text } from "./graph";
export const SOCIAL_STATE_COOKIE = "nre_social_oauth";
export const SOCIAL_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "read_insights",
  "instagram_basic",
  "instagram_manage_insights",
] as const;
// Public Meta configuration identifier; deployments can override it below.
export const DEFAULT_SOCIAL_BUSINESS_LOGIN_CONFIG_ID = "1892970495387708";
export const SOCIAL_BUSINESS_SCOPES = [...SOCIAL_SCOPES, "business_management"] as const;
export function socialOAuthStart(userId: string, redirectUri: string, businessAccess = false) {
  const { id } = socialApp(),
    state = randomBytes(24).toString("hex");
  const url = new URL("https://www.facebook.com/v26.0/dialog/oauth");
  url.searchParams.set("client_id", id);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", (businessAccess ? SOCIAL_BUSINESS_SCOPES : SOCIAL_SCOPES).join(","));
  url.searchParams.set("state", state);
  url.searchParams.set("auth_type", "rerequest");
  const config = businessAccess
    ? process.env.SOCIAL_META_BUSINESS_LOGIN_CONFIG_ID?.trim() || DEFAULT_SOCIAL_BUSINESS_LOGIN_CONFIG_ID
    : process.env.SOCIAL_META_LOGIN_CONFIG_ID?.trim();
  if (config) url.searchParams.set("config_id", config);
  return {
    url: url.toString(),
    cookie: encryptMetaToken(
      JSON.stringify({ userId, state, issuedAt: Date.now(), businessAccess }),
    ),
  };
}
export function verifySocialState(
  cookie: string | undefined,
  state: string | null,
  userId: string,
) {
  try {
    if (!cookie || !isEncryptedMetaToken(cookie)) throw Error();
    const value = JSON.parse(decryptMetaToken(cookie));
    if (
      value.userId !== userId ||
      typeof state !== "string" ||
      typeof value.state !== "string" ||
      !/^[a-f0-9]{48}$/.test(state) ||
      value.state.length !== state.length ||
      !timingSafeEqual(Buffer.from(value.state), Buffer.from(state)) ||
      typeof value.issuedAt !== "number" ||
      Date.now() - value.issuedAt > 600000 ||
      Date.now() < value.issuedAt
    )
      throw Error();
    return {businessAccess:value.businessAccess === true};
  } catch {
    throw new ServiceError(
      "This connection attempt expired. Please connect again.",
      400,
    );
  }
}
export interface SocialPageGrant {
  id: string;
  name: string;
  category: string | null;
  token: string;
  instagramId: string | null;
  instagramUsername: string | null;
}
export async function completeSocialOAuth(code: string, redirectUri: string) {
  const { id, secret } = socialApp();
  const short = await socialGraph("oauth/access_token", {
    client_id: id,
    client_secret: secret,
    redirect_uri: redirectUri,
    code,
  });
  if (typeof short.access_token !== "string")
    throw new ServiceError("Meta did not return a social access grant.", 502);
  const long = await socialGraph("oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: id,
    client_secret: secret,
    fb_exchange_token: short.access_token,
  });
  if (typeof long.access_token !== "string")
    throw new ServiceError(
      "Meta did not return a lasting social access grant.",
      502,
    );
  const seconds =
    typeof long.expires_in === "number" &&
    Number.isFinite(long.expires_in) &&
    long.expires_in > 0
      ? Math.min(long.expires_in, 90 * 86400)
      : 60 * 86400;
  return {...await readSocialGrant(long.access_token), expiresAt: new Date(Date.now() + seconds * 1000)};
}

/** Read the current grant; shared by OAuth and an explicit owner-requested refresh. */
export async function readSocialGrant(token: string) {
  const profile = await socialGraph("me", {fields:"id,name"},token);
  const permission = await socialGraph("me/permissions", {}, token);
  if (typeof profile.id !== "string" || !/^\d+$/.test(profile.id))
    throw new ServiceError("Meta could not confirm this profile.", 502);
  const scopes = Array.isArray(permission.data)
    ? permission.data
        .filter(
          (value) =>
            value &&
            typeof value === "object" &&
            value.status === "granted" &&
            typeof value.permission === "string",
        )
        .map((value) => value.permission as string)
    : [];
  if (
    !scopes.includes("pages_show_list") ||
    !scopes.includes("pages_read_engagement")
  )
    throw new ServiceError(
      "Allow Page access to connect Social Performance.",
      403,
    );
  const pages: SocialPageGrant[] = [],
    visited = new Set<string>();
  let after: string | undefined;
  do {
    const data = await socialGraph(
      "me/accounts",
      {
        fields: "id,name,access_token,category",
        limit: "100",
        ...(after ? { after } : {}),
      },
      token,
    );
    if (!Array.isArray(data.data))
      throw new ServiceError("Meta did not return a complete Page list.", 502);
    for (const raw of data.data) {
      if (
        !raw ||
        typeof raw !== "object" ||
        typeof raw.id !== "string" ||
        !/^\d+$/.test(raw.id) ||
        typeof raw.access_token !== "string" ||
        !raw.access_token
      )
        throw new ServiceError("Meta returned an incomplete Page grant.", 502);
      if (pages.some((page) => page.id === raw.id))
        throw new ServiceError(
          "Meta returned duplicate Page grants. Reconnect.",
          502,
        );
      pages.push({
        id: raw.id,
        name: text(raw.name, 300) || "Facebook Page",
        category: text(raw.category, 200) || null,
        token: raw.access_token,
        instagramId: null,
        instagramUsername: null,
      });
    }
    const paging = data.paging as
      { next?: unknown; cursors?: { after?: unknown } } | undefined;
    if (!paging?.next) {
      after = undefined;
      break;
    }
    if (
      typeof paging.cursors?.after !== "string" ||
      visited.has(paging.cursors.after) ||
      pages.length >= 200
    )
      throw new ServiceError(
        "The Page list is too large or incomplete. Connect fewer Pages and retry.",
        422,
      );
    after = paging.cursors.after;
    visited.add(after);
  } while (after);
  const pageAccessCheck=createPageAccessCheck(scopes,pages.length);
  if (!pages.length) pages.push(...await discoverTargetPages(token, profile.id, scopes, pageAccessCheck));
  const { forEachConcurrent } = await import("../for-each-concurrent");
  if (
    scopes.includes("instagram_basic") &&
    scopes.includes("instagram_manage_insights")
  )
    await forEachConcurrent(pages, 3, async (page) => {
      try {
        const raw = await socialGraph(
          page.id,
          { fields: "instagram_business_account{id,username}" },
          page.token,
        );
        const instagram = raw.instagram_business_account as
          { id?: unknown; username?: unknown } | undefined;
        if (typeof instagram?.id === "string" && /^\d+$/.test(instagram.id)) {
          page.instagramId = instagram.id;
          page.instagramUsername = text(instagram.username, 200) || null;
        }
      } catch {
        /* A missing Instagram grant must not discard a valid Facebook Page connection. */
      }
    });
  return {
    externalUserId: profile.id,
    name: text(profile.name,300) || "Facebook profile",
    token, scopes, pages, pageAccessCheck,
  };
}

export function socialSignedUser(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 20000) return null;
  try {
    const [signature, payload, extra] = value.split(".");
    if (!signature || !payload || extra) return null;
    const expected = createHmac("sha256", socialApp().secret)
        .update(payload)
        .digest(),
      actual = Buffer.from(signature, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      return null;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    return data.algorithm === "HMAC-SHA256" &&
      typeof data.user_id === "string" &&
      /^\d+$/.test(data.user_id)
      ? data.user_id
      : null;
  } catch {
    return null;
  }
}

/** A private, authenticated completion receipt contains no Meta user identifier. */
export function socialDeletionReceipt(code: string) {
  return encryptMetaToken(
    JSON.stringify({
      kind: "social-deletion-complete",
      code,
      completedAt: Date.now(),
    }),
  );
}
export function readSocialDeletionReceipt(
  receipt: unknown,
): { code: string; completedAt: string } | null {
  if (
    typeof receipt !== "string" ||
    receipt.length > 2000 ||
    !isEncryptedMetaToken(receipt)
  )
    return null;
  try {
    const value = JSON.parse(decryptMetaToken(receipt));
    if (
      value.kind !== "social-deletion-complete" ||
      typeof value.code !== "string" ||
      !/^[a-f0-9]{32}$/.test(value.code) ||
      !Number.isFinite(value.completedAt) ||
      value.completedAt > Date.now() ||
      Date.now() - value.completedAt > 30 * 86400000
    )
      return null;
    return {
      code: value.code,
      completedAt: new Date(value.completedAt).toISOString(),
    };
  } catch {
    return null;
  }
}
