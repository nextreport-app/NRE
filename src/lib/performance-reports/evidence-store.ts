import { createHash } from "node:crypto";
import type { Client } from "@/generated/prisma/client";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import { loadCompassContext } from "../compass/service";
import { compassFindings } from "../compass/model";
import { crmCompassSource, savedSnapshot } from "../compass/crm-evidence";
import { coachRecord, coachScope } from "../social/coach-store";
import { ownedSocialProperty, socialVersion } from "../social/service";
import {
  SOCIAL_REPORT_TIMEZONE,
  socialDay,
  socialRange,
  type SocialOverview,
} from "../social/model";
import { CONTENT_GOALS } from "../social/content-brief";
import {
  evidenceNote,
  type EvidenceInput,
  type EvidenceNote,
  type SavedNote,
} from "./evidence";

const digest = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
function changed(): never {
  throw new ServiceError(
    "The saved source changed or is unavailable. Refresh the dashboard and review it again.",
    409,
  );
}
type PageBinding = { pageId: string; instagramId: string | null };
function binding(c: Client, p: PageBinding | null) {
  return digest([
    c.id,
    c.userId,
    c.currency,
    c.timezone,
    c.metaAdAccountId,
    c.ga4PropertyId,
    c.gscSiteUrl,
    p?.pageId,
    p?.instagramId,
  ]);
}
const number = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n)
    ? "Unavailable"
    : new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(n);
type Rows = EvidenceNote["rows"];

export function aggregateLeadQuality(
  snapshot: ReturnType<typeof savedSnapshot.parse>,
): Rows {
  const exact = snapshot.campaigns.filter(
    (c) => c.match === "matched" && !!c.campaignId && c.matureRecords > 0,
  );
  const total = (key: "leads" | "qualified" | "customers") =>
    exact.length && exact.every((c) => c[key] !== null)
      ? number(exact.reduce((n, c) => n + c[key]!, 0))
      : "Unavailable";
  const mature = snapshot.maturePeriod;
  return [
    [
      "Campaign IDs matched with mature records",
      number(new Set(exact.map((c) => c.campaignId)).size),
    ],
    [
      "Mature window",
      mature ? mature.start + " – " + mature.end : "Unavailable",
    ],
    ["Waiting period", snapshot.maturityDays + " days"],
    ["CRM leads in matched mature records", total("leads")],
    ["Qualified leads", total("qualified")],
    ["Recorded wins · payment collection unverified", total("customers")],
    ["Records still maturing", number(snapshot.immature)],
    [
      "Mature records without an exact campaign match",
      number(
        snapshot.campaigns
          .filter((c) => c.match !== "matched" || !c.campaignId)
          .reduce((n, c) => n + c.matureRecords, 0),
      ),
    ],
  ];
}
export function socialRows(
  data: SocialOverview,
  mode: "all" | "organic" | "paid",
): Rows {
  if (
    !data.availableModes.includes(mode) ||
    !data.metrics.some((m) => m.current[mode]?.value != null)
  )
    changed();
  const rows: Rows = data.metrics.map((m) => [
    m.label,
    number(m.previous[mode]?.value) + " → " + number(m.current[mode]?.value),
  ]);
  return [
    [
      "Previous period",
      data.range.previous.start + " – " + data.range.previous.end,
    ],
    [
      "Activity",
      mode === "all" ? "All activity" : mode === "paid" ? "Paid" : "Organic",
    ],
    ["Figures shown in each row", "Previous → current"],
    ...rows,
  ];
}

export async function prepareEvidence(
  userId: string,
  clientId: string,
  input: EvidenceInput,
  recommendation: string,
  dueDate: string | null,
) {
  const c = await prisma.client.findFirst({ where: { id: clientId, userId } });
  if (!c) throw new ServiceError("Client not found", 404);
  let note: EvidenceNote;
  let property: (PageBinding & { id: string }) | null = null;
  if (input.kind === "COMPASS") {
    const context = await loadCompassContext(userId, clientId, input.days);
    const finding = compassFindings(context).find(
      (f) => f.id === input.finding,
    );
    const source = context.sources.find((s) => s.id === finding?.sourceId);
    if (
      !finding ||
      !source?.current ||
      source.status !== "ready" ||
      source.checkedAt !== input.checkedAt
    )
      changed();
    note = {
      title: "Compass · " + source.name,
      start: source.current.startIso,
      end: source.current.endIso,
      checkedAt: input.checkedAt,
      zone: source.timezone,
      recommendation,
      rows: [
        [finding.title, "Finding"],
        [finding.evidence, "Evidence"],
        ...(source.previous
          ? [
              [
                source.previous.startIso + " – " + source.previous.endIso,
                "Compared with",
              ] as [string, string],
            ]
          : []),
      ],
    };
  } else if (input.kind === "CRM") {
    const saved = await prisma.crmSource.findUnique({
      where: { clientId },
      select: {
        provider: true,
        configJson: true,
        version: true,
        snapshotJson: true,
        lastError: true,
      },
    });
    const source = crmCompassSource(saved, c, 30, new Date());
    if (
      !saved?.snapshotJson ||
      source.status !== "ready" ||
      source.checkedAt !== input.checkedAt
    )
      changed();
    const snapshot = savedSnapshot.parse(JSON.parse(saved.snapshotJson));
    note = {
      title: "Lead quality · matched CRM records",
      start: snapshot.period.start,
      end: snapshot.period.end,
      zone: snapshot.timezone,
      checkedAt: snapshot.checkedAt,
      rows: aggregateLeadQuality(snapshot),
      recommendation,
    };
  } else {
    const page = await ownedSocialProperty(
      input.propertyId,
      userId,
      input.platform,
    );
    property = page;
    const label = input.platform === "instagram" ? "Instagram" : "Facebook";
    const name =
      input.platform === "instagram"
        ? "@" + (page.instagramUsername || page.instagramId)
        : page.name;
    const profile: [string, string] = [name, label];
    if (input.kind === "SOCIAL") {
      const key = input.start + ":" + input.end;
      let range;
      try {
        range = socialRange({ start: input.start, end: input.end });
      } catch {
        changed();
      }
      const row = await prisma.socialSnapshot.findUnique({
        where: {
          propertyId_platform_rangeKey: {
            propertyId: page.id,
            platform: input.platform,
            rangeKey: key,
          },
        },
      });
      if (!row) changed();
      const data: SocialOverview = JSON.parse(row.payload);
      if (
        data.version !== 1 ||
        data.sourceVersion !== socialVersion(page) ||
        data.platform !== input.platform ||
        data.propertyId !== page.id ||
        data.range.key !== key ||
        data.range.current.start !== range.current.start ||
        data.range.current.end !== range.current.end ||
        data.range.previous.start !== range.previous.start ||
        data.range.previous.end !== range.previous.end ||
        data.fetchedAt !== input.checkedAt ||
        Date.now() - Date.parse(data.fetchedAt) > 24 * 3600000
      )
        changed();
      note = {
        title: label + " · account activity",
        start: input.start,
        end: input.end,
        zone: SOCIAL_REPORT_TIMEZONE,
        checkedAt: input.checkedAt,
        rows: [profile, ...socialRows(data, input.mode)],
        recommendation,
      };
    } else {
      const scope = await coachScope(page.id, userId, input.platform, page);
      const saved = await prisma.performanceExperiment.findFirst({
        where: {
          ...scope,
          id: input.experimentId,
          version: input.version,
          status: "completed",
        },
      });
      if (!saved || (saved.clientId && saved.clientId !== clientId)) changed();
      const row = coachRecord(saved),
        review = row.publication?.review;
      if (
        !review ||
        !row.publication ||
        row.publication.post.platform !== input.platform
      )
        changed();
      const checkedAt = review.observation?.observedAt ?? row.updatedAt;
      note = {
        title: label + " · Content Coach lesson",
        start: socialDay(row.publication.post.publishedAt),
        end: socialDay(checkedAt),
        zone: SOCIAL_REPORT_TIMEZONE,
        checkedAt: new Date(checkedAt).toISOString(),
        recommendation,
        rows: [
          profile,
          ["Observational result", review.kind],
          ["Comparable posts", number(row.plan.peers.length)],
          [
            CONTENT_GOALS[row.plan.goal].metric + " · lifetime at observation",
            number(review.value),
          ],
          ["Peer median at comparable age", number(review.baseline)],
        ],
      };
    }
  }
  const clean = evidenceNote.parse(note);
  const link = binding(c, property);
  const id = digest([link, input, clean, dueDate, c.accountName]);
  return {
    id,
    clientId,
    propertyId: property?.id ?? null,
    kind: input.kind,
    binding: link,
    endIso: clean.end,
    sectionJson: JSON.stringify(clean),
    dueDate,
  };
}

export async function evidenceForMonth(
  client: Client,
  month: string,
): Promise<SavedNote[]> {
  const rows = await prisma.clientReportEvidence.findMany({
    where: {
      clientId: client.id,
      client: { userId: client.userId },
      endIso: { startsWith: month + "-" },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: {
      property: {
        select: {
          pageId: true,
          instagramId: true,
          connection: { select: { userId: true } },
        },
      },
    },
  });
  return rows.flatMap((row) => {
    if (
      (row.property && row.property.connection.userId !== client.userId) ||
      row.binding !== binding(client, row.property)
    )
      return [];
    try {
      const note = evidenceNote.parse(JSON.parse(row.sectionJson));
      if (note.end !== row.endIso || note.start > note.end) return [];
      return [
        {
          id: row.id,
          note,
          dueDate: row.dueDate,
          stale: Date.now() - Date.parse(note.checkedAt) > 48 * 3600000,
        },
      ];
    } catch {
      return [];
    }
  });
}
