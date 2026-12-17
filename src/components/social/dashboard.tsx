"use client";
import { PerformanceUpdateControl } from "../performance-update-control";
import { useEffectEvent } from "react";
import {
  usePerformancePeriodContext,
  publishPerformancePeriod,
} from "@/hooks/use-performance-navigation";
import {
  SocialCacheScope,
  socialFetch,
  clearSocialCache,
  readSocialCache,
  writeSocialCache,
  socialRequestKey,
} from "./session-cache";
import { useSocialConnectionRefresh } from "./use-connection-refresh";
import { WizardDatePicker } from "../report-upload-wizard/ui/wizard-date-picker";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PerformancePageHeader } from "../performance-page-header";
import {
  socialRange,
  shiftDay,
  type SocialPlatform,
  type SocialMode,
  type SocialGoal,
  type SocialOverview,
} from "@/lib/social/model";
import { SocialOverviewPanel, SocialAudiencePanel } from "./overview";
import { SocialContentExplorer } from "./content-explorer";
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
export function SocialPerformanceDashboard(props: {
  viewerId: string;
  connectionError?: string;
  connected?: boolean;
}) {
  return (
    <SocialCacheScope value={props.viewerId}>
      <SocialDashboardContent key={props.viewerId} {...props} />
    </SocialCacheScope>
  );
}
function SocialDashboardContent({
  viewerId,
  connectionError,
  connected,
}: {
  viewerId: string;
  connectionError?: string;
  connected?: boolean;
}) {
  const savedView = readSocialCache<{
    period: { days: 7 | 30; start?: string; end?: string };
    start: string;
    end: string;
    custom: boolean;
    mode: SocialMode;
  }>(viewerId, "view");
  const cachedProperties = connected
    ? undefined
    : readSocialCache<Properties>(
        viewerId,
        socialRequestKey("/api/social/properties"),
      );
  const [properties, setProperties] = useState<Properties | null>(
      cachedProperties ?? null,
    ),
    [loading, setLoading] = useState(!cachedProperties),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0),
    [propertyId, setPropertyId] = useState(""),
    [platform, setPlatform] = useState<SocialPlatform>("facebook"),
    [mode, setMode] = useState<SocialMode>("all"),
    [appliedScope, setAppliedScope] = useState<{
      propertyId: string;
      platform: SocialPlatform;
      mode: SocialMode;
    } | null>(null),
    [period, setPeriod] = useState<{
      days: 7 | 30;
      start?: string;
      end?: string;
    }>({ days: 30 }),
    [insightStatus, setInsightStatus] = useState<{
      busy: boolean;
      checkedAt?: string;
      error?: string;
    }>({ busy: true }),
    [calendarRequest, setCalendarRequest] = useState(0),
    [draftDays, setDraftDays] = useState<7 | 30>(30),
    [start, setStart] = useState(savedView?.start ?? ""),
    [end, setEnd] = useState(savedView?.end ?? ""),
    [custom, setCustom] = useState(false),
    [dateError, setDateError] = useState(""),
    [revision, setRevision] = useState(0),
    [removing, setRemoving] = useState("");
  usePerformancePeriodContext(
    period.start && period.end
      ? { days: "custom", start: period.start, end: period.end }
      : { days: period.days },
    (value) => {
      if (value.days === "custom") {
        setDraftDays(30);
        setStart(value.start);
        setEnd(value.end);
        setCustom(true);
      } else {
        setDraftDays(value.days);
        setCustom(false);
      }
    },
    { draft: true },
  );
  useEffect(() => {
    writeSocialCache(viewerId, "view", { period, start, end, custom, mode });
  }, [viewerId, period, start, end, custom, mode]);
  const refreshConnections = useCallback(() => {
    clearSocialCache(viewerId);
    setReload((value) => value + 1);
    setRevision((value) => value + 1);
  }, [viewerId]);
  const beginConnection = useSocialConnectionRefresh(
    viewerId,
    !!connected,
    refreshConnections,
  );
  useEffect(() => {
    const url = new URL(window.location.href);
    const dirty =
      url.searchParams.has("social_connected") ||
      url.searchParams.has("social_error") ||
      url.hash === "#_=_";
    if (!dirty) return;
    url.searchParams.delete("social_connected");
    url.searchParams.delete("social_error");
    if (url.hash === "#_=_") url.hash = "";
    window.history.replaceState(
      window.history.state,
      "",
      url.pathname + url.search + url.hash,
    );
  }, []);
  const goal: SocialGoal = "engagement";
  const preferenceKey = `nextreport-social:${viewerId}`;
  useEffect(() => {
    let active = true;
    async function load() {
      if (connected || reload > 0) clearSocialCache(viewerId);
      setLoading(
        !readSocialCache(
          viewerId,
          socialRequestKey("/api/social/properties"),
        ) && !properties,
      );
      setError("");
      try {
        const response = await socialFetch(viewerId, "/api/social/properties", {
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
        const initialPage =
          available.find((p) => p.id === saved.propertyId) ?? available[0];
        setAppliedScope((current) =>
          current && available.some((p) => p.id === current.propertyId)
            ? current
            : {
                propertyId:
                  available.find((p) => p.id === saved.propertyId)?.id ??
                  available[0]?.id ??
                  "",
                platform:
                  saved.platform === "instagram" && initialPage?.hasInstagram
                    ? "instagram"
                    : "facebook",
                mode: "all",
              },
        );
        setPropertyId((current) =>
          available.some((property) => property.id === current)
            ? current
            : (available.find((property) => property.id === saved.propertyId)
                ?.id ??
              available[0]?.id ??
              ""),
        );
        if (saved.platform === "instagram") setPlatform("instagram");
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
    // Properties only reload on mount or an explicit connection change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
          JSON.stringify({ propertyId, platform: activePlatform }),
        );
      } catch {}
  }, [propertyId, activePlatform, preferenceKey]);
  const scopeDirty =
    !appliedScope ||
    appliedScope.propertyId !== propertyId ||
    appliedScope.platform !== activePlatform ||
    appliedScope.mode !== mode;
  function applyScope() {
    setAppliedScope({ propertyId, platform: activePlatform, mode });
  }
  function dates(days: 7 | 30) {
    setDraftDays(days);
    setCustom(false);
    setDateError("");
  }
  const appliedPage = all.find((p) => p.id === appliedScope?.propertyId);
  const latestDate = socialRange({ days: 7 }).current.end;
  const earliestDate = shiftDay(latestDate, -88);
  const endLimit = start
    ? [latestDate, shiftDay(start, 29)].sort()[0]
    : latestDate;
  function applyDates() {
    try {
      socialRange({ start, end });
      applyScope();
      setInsightStatus({ busy: true });
      setPeriod({ days: 30, start, end });
      publishPerformancePeriod({ days: "custom", start, end });
      setDateError("");
      setRevision((v) => v + 1);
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
      clearSocialCache(viewerId);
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
    <div className="nre-social-page nre-performance-page mx-auto w-full min-w-0 space-y-6 text-dash-ink">
      <PerformancePageHeader view="social" />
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
                "Choose your Page",
                "See Facebook and linked Instagram accounts together.",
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
            <a
              className={socialPrimary}
              href="/api/social/meta/connect"
              target="_blank"
              rel="noopener noreferrer"
              title="Opens in a new tab"
            >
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
            <div className="flex flex-wrap items-end gap-4">
              <label className="w-full text-sm font-semibold sm:min-w-64 sm:flex-1">
                Business / Page
                <select
                  className={socialInput}
                  value={selected.id}
                  onChange={(event) => {
                    setPropertyId(event.target.value);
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
              <div>
                <p className="text-sm font-semibold">Date range</p>
                <div
                  role="group"
                  aria-label="Reporting period"
                  className="mt-2 flex flex-wrap gap-2"
                >
                  {([7, 30] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      aria-pressed={!custom && draftDays === days}
                      className={`${socialButton} ${!custom && draftDays === days ? "nre-social-selected" : ""}`}
                      onClick={() => dates(days)}
                    >
                      Last {days} days
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-pressed={custom}
                    className={`${socialButton} ${custom ? "nre-social-selected" : ""}`}
                    onClick={() => {
                      setCustom(true);
                      setCalendarRequest((n) => n + 1);
                    }}
                  >
                    Custom dates
                  </button>
                </div>
              </div>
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
                  className={`${socialButton} nre-social-platform ${activePlatform === value ? "nre-social-platform-active" : ""}`}
                  onClick={() => {
                    setPlatform(value);
                    setMode("all");
                  }}
                >
                  {value === "facebook"
                    ? `Facebook · ${selected.name}`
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
            {!custom && (
              <div className="mt-4">
                <PerformanceUpdateControl
                  busy={insightStatus.busy}
                  dirty={
                    scopeDirty || !!period.start || period.days !== draftDays
                  }
                  valid={!!insightStatus.checkedAt && !insightStatus.error}
                  checkedAt={insightStatus.checkedAt}
                  onClick={() => {
                    applyScope();
                    setInsightStatus({ busy: true });
                    setPeriod({ days: draftDays });
                    publishPerformancePeriod({ days: draftDays });
                    setRevision((v) => v + 1);
                  }}
                />
              </div>
            )}
            {insightStatus.error && (
              <p role="alert" className="mt-3 text-sm text-dash-error">
                Update did not complete: {insightStatus.error}
              </p>
            )}
            {custom && (
              <form
                className="nre-social-calendar mt-4 grid items-end gap-3 rounded-xl border border-dash-border bg-dash-card p-3 sm:max-w-3xl sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  applyDates();
                }}
              >
                <WizardDatePicker
                  openRequest={calendarRequest}
                  label="Start date"
                  placeholder="Choose start date"
                  value={start}
                  minIso={earliestDate}
                  maxIso={latestDate}
                  showYear
                  onChange={(day) => {
                    setStart(day);
                    setDateError("");
                    if (end && (end < day || end > shiftDay(day, 29)))
                      setEnd("");
                  }}
                />
                <WizardDatePicker
                  label="End date"
                  placeholder="Choose end date"
                  value={end}
                  minIso={start || earliestDate}
                  maxIso={endLimit}
                  showYear
                  onChange={(day) => {
                    setEnd(day);
                    setDateError("");
                  }}
                />
                <PerformanceUpdateControl
                  type="submit"
                  busy={insightStatus.busy}
                  disabled={!start || !end}
                  dirty={
                    scopeDirty || period.start !== start || period.end !== end
                  }
                  valid={!!insightStatus.checkedAt && !insightStatus.error}
                  checkedAt={insightStatus.checkedAt}
                />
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
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Opens in a new tab"
                >
                  Reconnect Facebook & Instagram →
                </a>
              </p>
            )}
          </section>
          {scopeDirty && (
            <p role="status" className="text-sm text-dash-ink-secondary">
              Showing {appliedPage?.name} ·{" "}
              {appliedScope?.platform === "instagram"
                ? "Instagram"
                : "Facebook"}
              . Selections not applied. Update to show the selected Page,
              platform and activity.
            </p>
          )}
          {appliedScope && (
            <SocialView
              key={`${appliedScope.propertyId}:${appliedScope.platform}:${JSON.stringify(period)}`}
              propertyId={appliedScope.propertyId}
              platform={appliedScope.platform}
              period={period}
              goal={goal}
              mode={appliedScope.mode}
              draftMode={mode}
              onMode={setMode}
              revision={revision}
              onStatus={setInsightStatus}
              onRefresh={() => {
                clearSocialCache(viewerId, true);
                setRevision((value) => value + 1);
              }}
            />
          )}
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
              target="_blank"
              rel="noopener noreferrer"
              onClick={beginConnection}
              onAuxClick={beginConnection}
              className={`${socialButton} mt-3`}
            >
              Connect another Facebook profile
            </a>
          )}
        </details>
      )}
      <aside
        aria-label="Social dashboard support"
        className="nre-social-help flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dash-border p-4"
      >
        <p className="text-sm font-semibold">
          Need help with your social insights?
        </p>
        <Link className={socialButton} href="/support">
          Get support
        </Link>
      </aside>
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
  draftMode,
  revision,
  onRefresh,
  onStatus,
}: {
  propertyId: string;
  platform: SocialPlatform;
  period: { days: 7 | 30; start?: string; end?: string };
  goal: SocialGoal;
  mode: SocialMode;
  draftMode: SocialMode;
  onMode: (mode: SocialMode) => void;
  revision: number;
  onRefresh: () => void;
  onStatus: (state: {
    busy: boolean;
    checkedAt?: string;
    error?: string;
  }) => void;
}) {
  const query = { platform, ...period },
    state = useSocialData<SocialOverview>(
      `/api/social/properties/${encodeURIComponent(propertyId)}/insights`,
      { ...query, force: false },
      revision,
    ),
    effectiveMode = state.data?.availableModes.includes(mode) ? mode : "all";
  const [contentStatus, setContentStatus] = useState<{
    busy: boolean;
    checkedAt?: string;
    error?: string;
  }>({ busy: true });
  const reportStatus = useEffectEvent(onStatus);
  useEffect(() => {
    reportStatus({
      busy: state.busy || contentStatus.busy,
      checkedAt:
        state.data?.fetchedAt && contentStatus.checkedAt
          ? [state.data.fetchedAt, contentStatus.checkedAt].sort()[0]
          : undefined,
      error: state.error || contentStatus.error || undefined,
    });
  }, [state.busy, state.data?.fetchedAt, state.error, revision, contentStatus]);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {state.data && state.data.availableModes.length > 1 ? (
          <label className="flex items-center gap-2 text-sm font-medium">
            Activity
            <select
              aria-label="Activity"
              className="rounded-lg border border-dash-border bg-dash-card px-3 py-2"
              value={draftMode}
              disabled={state.busy}
              onChange={(event) => onMode(event.target.value as SocialMode)}
            >
              {state.data.availableModes.map((value) => (
                <option key={value} value={value}>
                  {value === "all"
                    ? "All activity"
                    : value === "organic"
                      ? "Organic"
                      : "Paid"}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span />
        )}
      </div>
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
          <a
            className={`${socialButton} ml-2`}
            href="/api/social/meta/connect"
            target="_blank"
            rel="noopener noreferrer"
            title="Opens in a new tab"
          >
            Reconnect
          </a>
        </div>
      )}
      {state.data && (
        <>
          <SocialOverviewPanel
            data={state.data}
            mode={effectiveMode}
            goal={goal}
          />
          <SocialAudiencePanel data={state.data} />
        </>
      )}
      <SocialContentExplorer
        propertyId={propertyId}
        query={query}
        mode={effectiveMode}
        revision={revision}
        onStatus={setContentStatus}
      />
    </>
  );
}
