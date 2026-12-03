"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { CampaignPerformance } from "@/lib/performance-monitor/facts";
import type { DrilldownResponse } from "@/lib/performance-monitor/drilldown";
import { campaignKey } from "@/lib/performance-monitor/explorer";
import {
  withCampaigns,
  type DashboardCustomization,
} from "@/lib/performance-monitor/customization";
import { CustomizationIcon } from "./meta-customization-summary";
const button =
  "nre-meta-tree-toggle inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dash-border px-3 py-2 text-sm font-semibold text-dash-accent disabled:cursor-not-allowed disabled:opacity-50";
const checkbox = "mt-1 h-4 w-4 shrink-0 accent-dash-accent";
type Props = {
  clientId: string;
  checkedAt: string;
  campaigns: CampaignPerformance[];
  value: DashboardCustomization;
  onChange: (next: DashboardCustomization) => void;
  disabled: boolean;
};
export function MetaHierarchySelection(props: Props) {
  const { campaigns, value, onChange, disabled } = props,
    [search, setSearch] = useState("");
  const ids = campaigns.map(campaignKey),
    canFilter = campaigns.every((row) => row.id && /^\d+$/.test(row.id)),
    selectedCount =
      value.filters.campaignIds === null
        ? campaigns.length
        : value.filters.campaignIds.length;
  function toggle(id: string, checked: boolean) {
    const selected = new Set(value.filters.campaignIds ?? ids);
    if (checked) selected.add(id);
    else selected.delete(id);
    onChange(withCampaigns(value, [...selected]));
  }
  const shown = campaigns.filter((row) =>
    row.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <section
      aria-label="Campaign selection"
      className="nre-meta-customization-card rounded-xl border border-dash-border bg-dash-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="nre-meta-customization-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
            <CustomizationIcon kind="campaign" />
          </span>
          <div>
            <h4 className="text-lg font-semibold">Campaign selection</h4>
            <p className="mt-1 text-sm text-dash-ink-secondary">
              Expand a campaign to choose ad sets, then expand an ad set to
              choose ads.
            </p>
          </div>
        </div>
        <span className="nre-meta-customization-value rounded-full px-3 py-1 text-sm">
          {selectedCount} of {campaigns.length} campaigns selected
        </span>
      </div>
      <div className="my-4 flex flex-wrap items-center gap-3 border-t border-dash-border pt-4">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            className={checkbox}
            disabled={disabled || !canFilter}
            checked={selectedCount === campaigns.length && campaigns.length > 0}
            ref={(node) => {
              if (node)
                node.indeterminate =
                  selectedCount > 0 && selectedCount < campaigns.length;
            }}
            onChange={(event) =>
              onChange(withCampaigns(value, event.target.checked ? null : []))
            }
          />
          Select all campaigns
        </label>
        <input
          type="search"
          className="ml-auto w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm sm:max-w-xs"
          aria-label="Search campaigns"
          placeholder="Search campaigns…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {!canFilter && (
        <p className="mb-3 text-sm">
          Refresh Meta data before filtering campaigns.
        </p>
      )}
      <ul className="divide-y divide-dash-border rounded-xl border border-dash-border">
        {shown.map((campaign) => {
          const id = campaignKey(campaign),
            checked =
              value.filters.campaignIds === null ||
              value.filters.campaignIds.includes(id),
            sets = value.adsets.filter((row) => row.campaignId === id),
            ads = value.ads.filter((row) => row.campaignId === id);
          return (
            <li key={id} className="p-3 sm:p-4">
              <EntityBranch
                {...props}
                key={`${props.checkedAt}:${id}`}
                level="adset"
                campaignId={id}
                name={campaign.name}
                selected={checked}
                count={sets.length}
                disabled={disabled || !canFilter || !checked}
                row={
                  <label className="flex w-full min-w-0 flex-1 cursor-pointer items-start gap-3 text-base sm:w-auto font-medium">
                    <input
                      type="checkbox"
                      className={checkbox}
                      aria-label={campaign.name}
                      checked={checked}
                      disabled={disabled || !canFilter}
                      onChange={(event) => toggle(id, event.target.checked)}
                    />
                    <span className="min-w-0 break-words">
                      {campaign.name}
                      {(sets.length > 0 || ads.length > 0) && (
                        <span className="mt-1 block text-xs font-normal text-dash-ink-secondary">
                          {sets.length}{" "}
                          {sets.length === 1 ? "ad set" : "ad sets"} ·{" "}
                          {ads.length} {ads.length === 1 ? "ad" : "ads"}{" "}
                          selected
                        </span>
                      )}
                    </span>
                  </label>
                }
              />
            </li>
          );
        })}
      </ul>
      {!shown.length && (
        <p className="mt-3 text-sm text-dash-ink-secondary">
          {campaigns.length
            ? "No matching campaigns."
            : "No campaigns had spend in this period."}
        </p>
      )}
      <p className="mt-3 text-sm text-dash-ink-secondary">
        Ad sets and ads are optional and start unchecked. Selecting a campaign
        does not select its ad sets or ads.
      </p>
    </section>
  );
}
type BranchProps = Props & {
  level: "adset" | "ad";
  campaignId: string;
  adsetId?: string;
  name: string;
  selected: boolean;
  count: number;
  row: ReactNode;
};
function EntityBranch({
  level,
  campaignId,
  adsetId,
  name,
  selected,
  count,
  row,
  ...props
}: BranchProps) {
  const { clientId, checkedAt, value, onChange, disabled } = props,
    id = useId();
  const [open, setOpen] = useState(false),
    [data, setData] = useState<DrilldownResponse | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const state = useRef({
      active: true,
      sequence: 0,
      controller: null as AbortController | null,
    }),
    cache = useRef(new Map<number, DrilldownResponse>());
  useEffect(() => {
    const current = state.current;
    current.active = true;
    return () => {
      current.active = false;
      current.sequence++;
      current.controller?.abort();
    };
  }, []);
  const label = level === "adset" ? "Ad sets" : "Ads",
    rows = level === "adset" ? value.adsets : value.ads;
  async function load(page = 0) {
    const current = state.current,
      sequence = ++current.sequence;
    current.controller?.abort();
    const controller = new AbortController();
    current.controller = controller;
    setBusy(true);
    setError("");
    setData(null);
    try {
      let result = cache.current.get(page);
      if (!result) {
        const response = await fetch(
            `/api/clients/${encodeURIComponent(clientId)}/performance-drilldown`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                level,
                campaignId,
                ...(level === "ad" ? { adsetId } : {}),
                checkedAt,
                page,
                catalogOnly: true,
              }),
              signal: controller.signal,
            },
          ),
          body = await response.json();
        if (!response.ok) throw Error(body.error ?? `${label} could not load.`);
        if (
          body.sourceCheckedAt !== checkedAt ||
          body.campaignId !== campaignId ||
          body.level !== level ||
          (level === "ad" && body.adsetId !== adsetId) ||
          body.page !== page ||
          !Number.isInteger(body.total) ||
          body.total < 0 ||
          !Number.isInteger(body.pages) ||
          body.pages < 1 ||
          !Array.isArray(body.entities) ||
          new Set(body.entities.map((entity: { id: string }) => entity.id))
            .size !== body.entities.length ||
          body.entities.some(
            (entity: { id: string; name: string; adsetId: string }) =>
              typeof entity.id !== "string" ||
              !/^\d+$/.test(entity.id) ||
              typeof entity.name !== "string" ||
              (level === "ad" && entity.adsetId !== adsetId),
          )
        )
          throw Error("The comparison changed. Refresh and try again.");
        result = body as DrilldownResponse;
        cache.current.set(page, result);
      }
      if (current.active && sequence === current.sequence) setData(result);
    } catch (error) {
      if (current.active && sequence === current.sequence)
        setError(
          error instanceof Error ? error.message : `${label} could not load.`,
        );
    } finally {
      if (current.active && sequence === current.sequence) setBusy(false);
    }
  }
  function select(
    entity: DrilldownResponse["entities"][number],
    checked: boolean,
  ) {
    if (level === "adset")
      onChange({
        ...value,
        adsets: checked
          ? [...value.adsets, { id: entity.id, name: entity.name, campaignId }]
          : value.adsets.filter((item) => item.id !== entity.id),
        ads: checked
          ? value.ads
          : value.ads.filter((item) => item.adsetId !== entity.id),
      });
    else
      onChange({
        ...value,
        ads: checked
          ? [
              ...value.ads,
              {
                id: entity.id,
                name: entity.name,
                campaignId,
                adsetId: adsetId!,
                adsetName: name,
              },
            ]
          : value.ads.filter((item) => item.id !== entity.id),
      });
  }
  const visible = open && (level === "ad" || selected);
  return (
    <div>
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
        {row}
        <button
          type="button"
          className={`${button} ml-auto`}
          aria-label={`${label} for ${name}`}
          aria-expanded={visible}
          aria-controls={id}
          disabled={disabled}
          onClick={() => {
            setOpen(!open);
            if (!open && !data && !busy) void load();
          }}
        >
          {data
            ? `${data.total} ${data.total === 1 ? (level === "adset" ? "ad set" : "ad") : label.toLowerCase()}`
            : label}
          {count > 0 && (
            <span className="rounded-full bg-blue-500/10 px-2 text-xs">
              {count} selected
            </span>
          )}
          <span aria-hidden="true">{visible ? "▴" : "▾"}</span>
        </button>
      </div>
      {visible && (
        <div
          id={id}
          className="nre-meta-tree-children mt-3 rounded-lg border border-dash-border bg-dash-bg p-3 sm:ml-7 sm:p-4"
        >
          {count > 0 && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                {count}{" "}
                {count === 1
                  ? level === "adset"
                    ? "ad set"
                    : "ad"
                  : label.toLowerCase()}{" "}
                selected
              </span>
              <button
                type="button"
                className="min-h-11 cursor-pointer font-semibold text-dash-accent"
                disabled={disabled}
                onClick={() =>
                  onChange(
                    level === "adset"
                      ? {
                          ...value,
                          adsets: value.adsets.filter(
                            (item) => item.campaignId !== campaignId,
                          ),
                          ads: value.ads.filter(
                            (item) => item.campaignId !== campaignId,
                          ),
                        }
                      : {
                          ...value,
                          ads: value.ads.filter(
                            (item) => item.adsetId !== adsetId,
                          ),
                        },
                  )
                }
              >
                Clear selected {label.toLowerCase()}
              </button>
            </div>
          )}
          {level === "ad" && !selected && (
            <p className="mb-3 text-sm text-dash-ink-secondary">
              Select this ad set to include individual ads.
            </p>
          )}
          {busy && (
            <p role="status" className="text-sm">
              Loading {label.toLowerCase()}…
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-dash-error">
              {error}{" "}
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() => void load()}
              >
                Retry
              </button>
            </p>
          )}
          {data && (
            <>
              <ul className="divide-y divide-dash-border">
                {data.entities.map((entity) => {
                  const checked = rows.some((item) => item.id === entity.id),
                    limit = rows.length >= 50 && !checked;
                  const entityRow = (
                    <label className="flex w-full min-w-0 flex-1 cursor-pointer items-start gap-3 text-sm sm:w-auto">
                      <input
                        type="checkbox"
                        className={checkbox}
                        checked={checked}
                        disabled={disabled || busy || limit || !selected}
                        onChange={(event) =>
                          select(entity, event.target.checked)
                        }
                      />
                      <span className="min-w-0 break-words">
                        <span className="mb-1 block text-xs text-dash-ink-secondary">
                          {level === "adset" ? "Ad set" : "Ad"}
                        </span>
                        {entity.name}
                      </span>
                    </label>
                  );
                  return (
                    <li key={entity.id} className="py-3 first:pt-0 last:pb-0">
                      {level === "adset" ? (
                        <EntityBranch
                          {...props}
                          level="ad"
                          campaignId={campaignId}
                          adsetId={entity.id}
                          name={entity.name}
                          selected={checked}
                          count={
                            value.ads.filter(
                              (item) => item.adsetId === entity.id,
                            ).length
                          }
                          row={entityRow}
                        />
                      ) : (
                        entityRow
                      )}
                    </li>
                  );
                })}
              </ul>
              {!data.entities.length && (
                <p className="text-sm text-dash-ink-secondary">
                  No {label.toLowerCase()} had spend in this period.
                </p>
              )}
              {data.pages > 1 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-dash-border pt-3 text-sm">
                  <span>
                    Page {data.page + 1} of {data.pages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={button}
                      disabled={disabled || busy || data.page === 0}
                      onClick={() => void load(data.page - 1)}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className={button}
                      disabled={disabled || busy || data.page + 1 >= data.pages}
                      onClick={() => void load(data.page + 1)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          {rows.length >= 50 && (
            <p className="mt-3 text-xs text-dash-ink-secondary">
              Up to 50 {label.toLowerCase()} can be selected across campaigns.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
