import { createHmac } from "node:crypto";
import { metaApiVersion, ensureFreshMetaAccessToken } from "../meta-api";
import {
  resolveClientUser,
  updateResolvedProviderUser,
} from "../client-provider-connections";
import { decryptMetaToken, encryptMetaToken } from "../meta-token-storage";
import { ServiceError } from "../service-error";
import type { Client, User } from "@/generated/prisma/client";
import type { RevenueSnapshot } from "./model";
import { moveDay } from "./model";
import { applyCampaignSpend } from "./report";
async function graph(
  path: string,
  params: Record<string, string>,
  token: string,
  deadline: number,
) {
  if (!/^(?:act_\d+)(?:\/(?:campaigns|insights))?$/.test(path))
    throw Error("Invalid Meta resource");
  const version = metaApiVersion(),
    secret = process.env.META_APP_SECRET;
  if (!/^v\d+\.\d+$/.test(version) || !secret)
    throw Error("Meta is not configured");
  const remaining = deadline - Date.now();
  if (remaining < 1000) throw Error("Meta deadline");
  const url = new URL(`https://graph.facebook.com/${version}/${path}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  url.searchParams.set(
    "appsecret_proof",
    createHmac("sha256", secret).update(token).digest("hex"),
  );
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(Math.min(20000, remaining)),
    });
  } catch {
    throw Error("Meta unavailable");
  }
  if (!response.ok) throw Error("Meta unavailable");
  const raw = await response.json();
  if (!raw || raw.error) throw Error("Meta unavailable");
  return raw;
}
async function all(
  path: string,
  params: Record<string, string>,
  token: string,
  deadline: number,
) {
  const result: Record<string, unknown>[] = [],
    seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const raw = await graph(
      path,
      { ...params, limit: "100", ...(cursor ? { after: cursor } : {}) },
      token,
      deadline,
    );
    if (
      !Array.isArray(raw.data) ||
      raw.data.some((r: unknown) => !r || typeof r !== "object")
    )
      throw Error("Incomplete Meta rows");
    result.push(...raw.data);
    if (result.length > 5000) throw Error("Meta catalog too large");
    const next = raw.paging?.next ? raw.paging?.cursors?.after : undefined;
    if (
      next !== undefined &&
      (typeof next !== "string" || next.length > 2048 || seen.has(next))
    )
      throw Error("Incomplete Meta cursor");
    if (next) seen.add(next);
    cursor = next;
  } while (cursor);
  return result;
}
export async function matchMetaSpend(
  client: Client & { user: User },
  snapshot: RevenueSnapshot,
  deadline: number,
) {
  if (!snapshot.maturePeriod || !client.metaAdAccountId) return snapshot;
  try {
    const account = client.metaAdAccountId.replace(/^act_/, "");
    if (!/^\d+$/.test(account)) throw Error("Unlinked Meta account");
    const owner = await resolveClientUser(client.user, client);
    if (!owner.metaAdsEnabled || !owner.metaAccessToken)
      throw Error("Meta not connected");
    const access = await ensureFreshMetaAccessToken({
      accessToken: decryptMetaToken(owner.metaAccessToken),
      tokenExpiresAt: owner.metaTokenExpiresAt,
    });
    if (access.refreshed)
      await updateResolvedProviderUser(
        {
          where: { id: client.userId },
          data: {
            metaAccessToken: encryptMetaToken(access.accessToken),
            metaTokenExpiresAt: access.tokenExpiresAt,
          },
        },
        owner,
      );
    const metadata = await graph(
      `act_${account}`,
      { fields: "id,currency,timezone_name" },
      access.accessToken,
      deadline,
    );
    if (metadata.id !== `act_${account}`) throw Error("Wrong Meta account");
    if (metadata.currency !== snapshot.currency)
      return {
        ...snapshot,
        metaStatus:
          "Meta currency differs from the CRM report currency. No cost ratios or automatic FX conversion were applied.",
      };
    if (
      typeof metadata.timezone_name !== "string" ||
      new Intl.DateTimeFormat("en", {
        timeZone: metadata.timezone_name,
      }).resolvedOptions().timeZone !==
        new Intl.DateTimeFormat("en", {
          timeZone: snapshot.timezone,
        }).resolvedOptions().timeZone
    )
      return {
        ...snapshot,
        metaStatus:
          "Meta reporting timezone differs from the CRM cohort timezone. Align the client timezone and sync again; cost ratios were withheld.",
      };
    const catalog = await all(
        `act_${account}/campaigns`,
        { fields: "id,name" },
        access.accessToken,
        deadline,
      ),
      costs = new Map<string, { name: string; spend: number }>();
    for (const row of catalog) {
      if (typeof row.id !== "string" || !/^\d+$/.test(row.id))
        throw Error("Invalid campaign catalog");
      costs.set(row.id, {
        name: typeof row.name === "string" ? row.name : row.id,
        spend: 0,
      });
    }
    let start = snapshot.maturePeriod.start;
    const end = snapshot.maturePeriod.end;
    while (start <= end) {
      const until = moveDay(start, 29) < end ? moveDay(start, 29) : end,
        rows = await all(
          `act_${account}/insights`,
          {
            level: "campaign",
            fields: "campaign_id,campaign_name,spend,date_start,date_stop",
            time_increment: "all_days",
            time_range: JSON.stringify({ since: start, until }),
          },
          access.accessToken,
          deadline,
        ),
        seen = new Set<string>();
      for (const row of rows) {
        if (
          typeof row.campaign_id !== "string" ||
          !/^\d+$/.test(row.campaign_id) ||
          seen.has(row.campaign_id) ||
          typeof row.spend !== "string" ||
          !/^\d+(\.\d{1,2})?$/.test(row.spend) ||
          row.date_start !== start ||
          row.date_stop !== until
        )
          throw Error("Incomplete campaign spend");
        seen.add(row.campaign_id);
        const value = costs.get(row.campaign_id) ?? {
            name:
              typeof row.campaign_name === "string"
                ? row.campaign_name
                : row.campaign_id,
            spend: 0,
          },
          cents =
            Math.round(value.spend * 100) + Math.round(Number(row.spend) * 100);
        if (!Number.isSafeInteger(cents) || cents > 1e14)
          throw Error("Invalid spend");
        costs.set(row.campaign_id, { ...value, spend: cents / 100 });
      }
      start = moveDay(until, 1);
    }
    return applyCampaignSpend(snapshot, costs);
  } catch (error) {
    if (error instanceof ServiceError && error.status === 404)
      return {
        ...snapshot,
        metaStatus:
          "Meta is not available for this client. CRM outcomes were synced without costs.",
      };
    return {
      ...snapshot,
      metaStatus:
        "Meta spend could not be fully verified for this sync. CRM outcomes are available; cost ratios remain unavailable. Reconnect or retry Meta.",
    };
  }
}
