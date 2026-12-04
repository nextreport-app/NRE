"use client";
import { PerformanceDecisionPanel } from "../performance-decision-panel";
import { socialDecisions } from "@/lib/performance-decisions/model";
import { RefreshIcon } from "../refresh-icon";
import Link from "next/link";
import { useEffect, useState } from "react";
import { OverviewNavigation } from "../overview-navigation";
import {
  socialRange,
  type SocialPlatform,
  type SocialMode,
  type SocialGoal,
  type SocialOverview,
} from "@/lib/social/model";
import { SocialOverviewPanel, SocialAudiencePanel } from "./overview";
import { SocialContentExplorer } from "./content-explorer";
import { SocialAudienceBreakdown } from "./audience-breakdown";
import {
  socialButton,
  socialPrimary,
  socialInput,
  useSocialData,
  SocialSectionIcon,
} from "./shared";
interface Property {
  id: string;
  name: string;
  category: string | null;
  instagramUsername: string | null;
  hasInstagram: boolean;
}
interface Connection {
  id: string;
  name: string;
  expired: boolean;
  properties: Property[];
}
interface Properties {
  configured: boolean;
  connections: Connection[];
}
const connectionErrors: Record<string, string> = {
  not_configured:
    "Social connections are being set up. Please contact support.",
  access_required:
    "Verify your email and make sure your account has active access before connecting.",
  cancelled:
    "The Meta connection was cancelled. You can try again whenever you are ready.",
  missing_code: "Meta did not complete the connection. Please try again.",
  connection_failed:
    "The social connection could not complete. Check your Page permissions and try again.",
};
export function SocialPerformanceDashboard({
  viewerId,
  connectionError,
  connected,
}: {
  viewerId: string;
  connectionError?: string;
  connected?: boolean;
}) {
  const [properties, setProperties] = useState<Properties | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0),
    [propertyId, setPropertyId] = useState(""),
    [platform, setPlatform] = useState<SocialPlatform>("facebook"),
    [goal, setGoal] = useState<SocialGoal>("discovery"),
    [mode, setMode] = useState<SocialMode>("all"),
    [period, setPeriod] = useState<{
      days: 7 | 30;
      start?: string;
      end?: string;
    }>({ days: 30 }),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [custom, setCustom] = useState(false),
    [dateError, setDateError] = useState(""),
    [revision, setRevision] = useState(0),
    [removing, setRemoving] = useState("");
  useEffect(() => {
    const url = new URL(window.location.href);
    const dirty = url.searchParams.has("social_connected") || url.searchParams.has("social_error") || url.hash === "#_=_";
    if (!dirty) return;
    url.searchParams.delete("social_connected");
    url.searchParams.delete("social_error");
    if (url.hash === "#_=_") url.hash = "";
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);
  const preferenceKey = `nextreport-social:${viewerId}`;
  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch("/api/social/properties", {
            cache: "no-store",
          }),
          data = await response.json();
        if (!response.ok)
          throw Error(data.error ?? "Social pages could not load.");
        if (!Array.isArray(data.connections))
          throw Error("Social pages could not load.");
        if (!active) return;
        setProperties(data);
        const available = (data.connections as Connection[]).flatMap(
          (connection) => connection.properties,
        );
        let saved: { propertyId?: string; platform?: string; goal?: string } =
          {};
        try {
          saved = JSON.parse(localStorage.getItem(preferenceKey) ?? "{}");
        } catch {}
        setPropertyId((current) =>
          available.some((property) => property.id === current)
            ? current
            : (available.find((property) => property.id === saved.propertyId)
                ?.id ??
              available[0]?.id ??
              ""),
        );
        if (saved.platform === "instagram") setPlatform("instagram");
        if (["discovery", "engagement", "enquiries"].includes(saved.goal ?? ""))
          setGoal(saved.goal as SocialGoal);
      } catch (error) {
        if (active)
          setError(
            error instanceof Error
              ? error.message
              : "Social pages could not load.",
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [preferenceKey, reload]);
  const all =
      properties?.connections.flatMap((connection) =>
        connection.properties.map((property) => ({ ...property, connection })),
      ) ?? [],
    selected = all.find((property) => property.id === propertyId),
    activePlatform =
      platform === "instagram" && selected?.hasInstagram
        ? "instagram"
        : "facebook";
  useEffect(() => {
    if (propertyId)
      try {
        localStorage.setItem(
          preferenceKey,
          JSON.stringify({ propertyId, platform: activePlatform, goal }),
        );
      } catch {}
  }, [propertyId, activePlatform, goal, preferenceKey]);
  function dates(days: 7 | 30) {
    setPeriod({ days });
    setCustom(false);
    setDateError("");
    setRevision(0);
  }
  function applyDates() {
    try {
      socialRange({ start, end });
      setPeriod({ days: 30, start, end });
      setDateError("");
      setRevision(0);
    } catch (error) {
      setDateError(
        error instanceof Error ? error.message : "Choose valid dates.",
      );
    }
  }
  async function disconnect(connection: Connection) {
    if (
      !window.confirm(
        `Disconnect ${connection.name} from Social Performance? Its social pages and saved insights will be removed.`,
      )
    )
      return;
    setRemoving(connection.id);
    setError("");
    try {
      const response = await fetch("/api/social/properties", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId: connection.id }),
      });
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error ?? "Connection could not be removed.");
      setReload((value) => value + 1);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Connection could not be removed.",
      );
    } finally {
      setRemoving("");
    }
  }
  return (
    <div className="nre-social-page space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Social Performance</h1>
        <p className="mt-2 text-base text-dash-ink-secondary">
          Understand your Facebook Page and Instagram content. See what changed
          and decide what to try next.
        </p>
        <OverviewNavigation current="social" />
      </header>
      {connectionError && (
        <p
          role="alert"
          className="rounded-xl border border-dash-border bg-dash-card p-4 text-sm"
        >
          {connectionErrors[connectionError] ??
            "The social connection could not complete. Please try again."}
        </p>
      )}
      {connected && (
        <p
          role="status"
          className="rounded-xl border border-blue-300/40 bg-blue-500/5 p-3 text-sm"
        >
          Social connection saved. Choose a Page below to explore its insights.
        </p>
      )}
      {loading && (
        <p role="status" className="text-sm">
          Loading your social pages…
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-dash-border bg-dash-card p-4 text-sm text-red-500"
        >
          {error}{" "}
          <button
            type="button"
            className={socialButton}
            onClick={() => setReload((value) => value + 1)}
          >
            Retry pages
          </button>
        </div>
      )}
      {!loading && properties && all.length === 0 && (
        <section className="nre-social-hero rounded-2xl border border-dash-border p-5 sm:p-7">
          <div className="flex items-start gap-3">
            <SocialSectionIcon kind="overview" />
            <div>
              <h2 className="text-2xl font-bold">
                Start with your business Page
              </h2>
              <p className="mt-2 max-w-2xl text-base text-dash-ink-secondary">
                Connect Pages you manage and their linked Instagram professional
                accounts. You can use this dashboard without creating a client
                workspace.
              </p>
            </div>
          </div>
          <ol className="my-5 grid gap-3 sm:grid-cols-3">
            {[
              [
                "1",
                "Connect your Page",
                "Choose the Pages you want NextReport to read.",
              ],
              [
                "2",
                "Choose a focus",
                "Discovery, engagement or interest in your business.",
              ],
              [
                "3",
                "Learn from your content",
                "Compare trends and find ideas worth testing.",
              ],
            ].map(([n, title, body]) => (
              <li
                key={n}
                className="rounded-xl border border-dash-border bg-dash-card p-4"
              >
                <span className="nre-social-icon inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold">
                  {n}
                </span>
                <h3 className="mt-2 font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-dash-ink-secondary">{body}</p>
              </li>
            ))}
          </ol>
          {properties.configured ? (
            <a className={socialPrimary} href="/api/social/meta/connect">
              Connect Facebook & Instagram
            </a>
          ) : (
            <p className="text-sm text-dash-ink-secondary">
              Social connections are being set up.{" "}
              <Link className="nre-social-action font-semibold" href="/support">
                Contact support
              </Link>{" "}
              for access.
            </p>
          )}
          <p className="mt-3 text-xs text-dash-ink-secondary">
            Read-only Page and Instagram insights. Personal Facebook profiles
            and personal Instagram accounts are not supported.
          </p>
          {properties.connections.length > 0 && (
            <p className="mt-3 text-sm text-dash-ink-secondary">
              Meta did not return any Pages for this connection. Reconnect and
              select a Page you manage.
            </p>
          )}
        </section>
      )}
      {!loading && selected && (
        <>
          <section
            aria-label="Social dashboard filters"
            className="nre-social-hero rounded-2xl border border-dash-border p-4 sm:p-5"
          >
            <div className="grid items-end gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold">
                Business / Page
                <select
                  className={socialInput}
                  value={selected.id}
                  onChange={(event) => {
                    setPropertyId(event.target.value);
                    setRevision(0);
                    setMode("all");
                  }}
                >
                  {properties!.connections.map((connection) => (
                    <optgroup key={connection.id} label={connection.name}>
                      {connection.properties.map((property) => (
                        <option key={property.id} value={property.id}>
                          {property.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                My focus
                <select
                  className={socialInput}
                  value={goal}
                  onChange={(event) =>
                    setGoal(event.target.value as SocialGoal)
                  }
                >
                  <option value="discovery">Get discovered</option>
                  <option value="engagement">Build engagement</option>
                  <option value="enquiries">Drive enquiries</option>
                </select>
              </label>
            </div>
            <div
              role="group"
              aria-label="Social platform"
              className="mt-4 flex flex-wrap gap-2"
            >
              {(["facebook", "instagram"] as const).map((value) => (
                <button
                  type="button"
                  key={value}
                  disabled={value === "instagram" && !selected.hasInstagram}
                  title={
                    value === "instagram" && !selected.hasInstagram
                      ? "Link an Instagram professional account to this Page in Meta, then reconnect."
                      : undefined
                  }
                  aria-pressed={activePlatform === value}
                  className={`${socialButton} ${activePlatform === value ? "nre-social-selected" : ""}`}
                  onClick={() => {
                    setPlatform(value);
                    setMode("all");
                    setRevision(0);
                  }}
                >
                  {value === "facebook"
                    ? "Facebook"
                    : selected.instagramUsername
                      ? `Instagram · @${selected.instagramUsername}`
                      : "Instagram"}
                </button>
              ))}
            </div>
            {!selected.hasInstagram && (
              <p className="mt-2 text-xs text-dash-ink-secondary">
                Instagram insights need a professional account linked to this
                Facebook Page.
              </p>
            )}
            <div
              role="group"
              aria-label="Social reporting dates"
              className="mt-4 flex flex-wrap gap-2"
            >
              <button
                type="button"
                className={`${socialButton} ${!period.start && period.days === 7 ? "nre-social-selected" : ""}`}
                onClick={() => dates(7)}
              >
                Last 7 days
              </button>
              <button
                type="button"
                className={`${socialButton} ${!period.start && period.days === 30 ? "nre-social-selected" : ""}`}
                onClick={() => dates(30)}
              >
                Last 30 days
              </button>
              <button
                type="button"
                className={`${socialButton} ${custom ? "nre-social-selected" : ""}`}
                onClick={() => setCustom((value) => !value)}
              >
                Custom dates
              </button>
            </div>
            {custom && (
              <form
                className="mt-3 flex flex-wrap items-end gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  applyDates();
                }}
              >
                <label className="text-sm">
                  Start date
                  <input
                    type="date"
                    className={socialInput}
                    value={start}
                    onChange={(event) => setStart(event.target.value)}
                    required
                  />
                </label>
                <label className="text-sm">
                  End date
                  <input
                    type="date"
                    className={socialInput}
                    value={end}
                    onChange={(event) => setEnd(event.target.value)}
                    required
                  />
                </label>
                <button type="submit" className={socialButton}>
                  Apply dates
                </button>
              </form>
            )}
            {dateError && (
              <p role="alert" className="mt-3 text-sm text-red-500">
                {dateError}
              </p>
            )}
            {selected.connection.expired && (
              <p role="alert" className="mt-3 text-sm">
                This connection has expired.{" "}
                <a
                  className="nre-social-action font-semibold"
                  href="/api/social/meta/connect"
                >
                  Reconnect Facebook & Instagram →
                </a>
              </p>
            )}
          </section>
          <SocialView
            key={`${selected.id}:${activePlatform}:${JSON.stringify(period)}`}
            propertyId={selected.id}
            platform={activePlatform}
            period={period}
            goal={goal}
            mode={mode}
            onMode={setMode}
            revision={revision}
            onRefresh={() => setRevision((value) => value + 1)}
          />
        </>
      )}
      {!loading && properties && properties.connections.length > 0 && (
        <details className="rounded-xl border border-dash-border bg-dash-card p-4">
          <summary className="cursor-pointer font-semibold">
            Manage social connections
          </summary>
          <div className="mt-3 space-y-3">
            {properties.connections.map((connection) => (
              <div
                key={connection.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dash-border p-3"
              >
                <p className="text-sm font-medium">
                  {connection.name} · {connection.properties.length} Pages
                  {connection.expired ? " · Reconnect needed" : ""}
                </p>
                <button
                  type="button"
                  className={socialButton}
                  disabled={!!removing}
                  onClick={() => void disconnect(connection)}
                >
                  {removing === connection.id ? "Disconnecting…" : "Disconnect"}
                </button>
              </div>
            ))}
          </div>
          {properties.configured && (
            <a
              href="/api/social/meta/connect"
              className={`${socialButton} mt-3`}
            >
              Connect another Facebook profile
            </a>
          )}
        </details>
      )}
      <div className="nre-social-help flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dash-border p-4">
        <p className="text-sm font-semibold">
          Need help with your social insights?
        </p>
        <Link className={socialButton} href="/support">
          Get support
        </Link>
      </div>
    </div>
  );
}
function SocialView({
  propertyId,
  platform,
  period,
  goal,
  mode,
  onMode,
  revision,
  onRefresh,
}: {
  propertyId: string;
  platform: SocialPlatform;
  period: { days: 7 | 30; start?: string; end?: string };
  goal: SocialGoal;
  mode: SocialMode;
  onMode: (mode: SocialMode) => void;
  revision: number;
  onRefresh: () => void;
}) {
  const query = { platform, ...period },
    state = useSocialData<SocialOverview>(
      `/api/social/properties/${encodeURIComponent(propertyId)}/insights`,
      { ...query, force: false },
      revision,
    ),
    effectiveMode = state.data?.availableModes.includes(mode) ? mode : "all";
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Social activity attribution"
          className="flex flex-wrap gap-2"
        >
          {(["all", "organic", "paid"] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={effectiveMode === value}
              title={
                value !== "all" && !state.data?.availableModes.includes(value)
                  ? "Meta does not provide a reliable split for this view."
                  : undefined
              }
              disabled={
                state.busy || !state.data?.availableModes.includes(value)
              }
              className={`${socialButton} ${effectiveMode === value ? "nre-social-selected" : ""}`}
              onClick={() => onMode(value)}
            >
              {value === "all"
                ? "All activity"
                : value === "organic"
                  ? "Organic"
                  : "Paid"}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={socialButton}
          disabled={state.busy}
          onClick={onRefresh}
        >
          <RefreshIcon spinning={state.busy} />{" "}
          Refresh insights
        </button>
      </div>
      {state.data?.availableModes.length === 1 && (
        <p className="text-xs text-dash-ink-secondary">
          Meta provides combined totals for this view. Organic and paid filters
          unlock only when native, reliable split data is available.
        </p>
      )}
      {state.busy && (
        <p role="status" className="text-sm">
          Fetching available social insights…
        </p>
      )}
      {state.error && (
        <div
          role="alert"
          className="rounded-xl border border-dash-border bg-dash-card p-4 text-sm text-red-500"
        >
          {state.error}{" "}
          <button type="button" className={socialButton} onClick={onRefresh}>
            Retry insights
          </button>
          <a className={`${socialButton} ml-2`} href="/api/social/meta/connect">
            Reconnect
          </a>
        </div>
      )}
      {state.data && (
        <>
          <PerformanceDecisionPanel experimentScope={{provider:'social',propertyId,sourceKey:`${platform}:${effectiveMode}`}} decisions={socialDecisions(state.data,effectiveMode)} contextKey={`social:${propertyId}:${platform}:${effectiveMode}:${state.data.range.current.start}:${state.data.range.current.end}`} fresh={!state.error&&!state.busy} checkedAt={state.data.fetchedAt} maxAgeMs={2*3600000} current={`${state.data.range.current.start} – ${state.data.range.current.end}`} previous={`${state.data.range.previous.start} – ${state.data.range.previous.end}`} source={`Social Performance · ${platform} · ${effectiveMode}`} />
          <SocialOverviewPanel
            data={state.data}
            mode={effectiveMode}
            goal={goal}
          />
          <SocialAudiencePanel data={state.data} />
          {platform === "instagram" && (
            <section className="rounded-xl border border-dash-border bg-dash-card p-4">
              <SocialAudienceBreakdown propertyId={propertyId} />
            </section>
          )}
        </>
      )}
      <SocialContentExplorer
        propertyId={propertyId}
        query={query}
        mode={effectiveMode}
        goal={goal}
        revision={revision}
      />
    </>
  );
}
