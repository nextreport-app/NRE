"use client";
import { SaveReportEvidence } from "../save-report-evidence";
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
import { DateRangePicker } from "../date-range-picker";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PerformancePageHeader } from "../performance-page-header";
import {
  socialRange,
  SOCIAL_MAX_DAYS,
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
  sourceRevision?: string;
}
interface Connection {
  id: string;
  name: string;
  expired: boolean;
  facebookId?: string;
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
  business_access_required:"Facebook did not grant access to business-managed Pages. Reconnect and allow the requested access. If Facebook does not offer it, contact NextReport support.",
  no_pages: "Facebook returned no Page assets for this connection. Open Edit Page access, select NextReport Social in Facebook’s Business integrations, enable the relevant Pages, then use Refresh Pages.",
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
      displayedPeriod?: { startIso: string; endIso: string };
      busy: boolean;
      checkedAt?: string;
      error?: string;
    }>({ busy: true }),
    [draftDays, setDraftDays] = useState<7 | 30>(30),
    [start, setStart] = useState(savedView?.start ?? ""),
    [end, setEnd] = useState(savedView?.end ?? ""),
    [custom, setCustom] = useState(false),
    [revision, setRevision] = useState(0),
    [removing, setRemoving] = useState(""),
    [refreshingPages, setRefreshingPages] = useState(""),
    [connectionNotice, setConnectionNotice] = useState(""),
    [connectionCheck,setConnectionCheck] = useState<Record<string,unknown>|null>(null),
    [checkCopied,setCheckCopied] = useState(false);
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
        const requested = new URLSearchParams(window.location.search);
        if (available.some(p => p.id === requested.get("property"))) {
          saved = { ...saved, propertyId: requested.get("property")!, platform: requested.get("platform") ?? "facebook" };
        }
        const initialPage =
          available.find((p) => p.id === saved.propertyId) ?? available[0];
        setAppliedScope((current) =>
          !available.length ? null : current && available.some((p) => p.id === current.propertyId)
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
  const appliedPage = all.find((p) => p.id === appliedScope?.propertyId);
  const latestDate = socialRange({ days: 7 }).current.end;
  const earliestDate = shiftDay(latestDate, -88);
  async function refreshPages(connection: Connection) {
    setRefreshingPages(connection.id);
    setConnectionCheck(null);
    setCheckCopied(false);
    setConnectionNotice("");
    setError("");
    try {
      const response=await fetch("/api/social/connections/refresh",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({connectionId:connection.id}),signal:AbortSignal.timeout(90000)});
      const data=await response.json();
      if (!response.ok) {setConnectionCheck(data.check??null);throw Error(data.error ?? "Page access could not refresh.");}
      setConnectionNotice(`${data.pages} Pages found. Choose a Page to view its insights.`);
      refreshConnections();
    } catch(error) { setError(error instanceof Error ? error.message : "Page access could not refresh."); }
    finally {setRefreshingPages("");}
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
      {selected && appliedPage && <a href="#social-content-brief" className={socialButton}>Open Content Coach</a>}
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
      {connectionNotice && <p role="status" className="text-sm">{connectionNotice}</p>}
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
          {connectionCheck && <button type="button" className="mx-2 min-h-10 text-sm font-semibold underline" onClick={() => {void navigator.clipboard.writeText(JSON.stringify(connectionCheck,null,2)).then(()=>setCheckCopied(true)).catch(()=>setCheckCopied(false));}}>{checkCopied ? "Connection check copied" : "Copy connection check"}</button>}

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
            <div className="flex flex-wrap items-center gap-2">
            <a
              className={socialPrimary}
              href="/api/social/meta/connect"
              target="_blank"
              rel="noopener noreferrer"
              title="Opens in a new tab"
            >
              Connect Facebook & Instagram
            </a>
            <a className={socialButton} href="/api/social/meta/connect?business=1" target="_blank" rel="noopener noreferrer" onClick={beginConnection}>Connect business Pages</a>
            </div>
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
              For Pages owned by or shared through a Business Portfolio, use Connect business Pages.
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
              <DateRangePicker label="Social date range" displayedPeriod={insightStatus.displayedPeriod} timezone="America/Los_Angeles" maxIso={latestDate} minIso={earliestDate} maxDays={SOCIAL_MAX_DAYS}
                value={custom&&start&&end?{startIso:start,endIso:end}:{startIso:socialRange({days:draftDays}).current.start,endIso:latestDate}}
                validate={range=>{try{socialRange({start:range.startIso,end:range.endIso});return ""}catch(e){return e instanceof Error?e.message:"Choose valid dates."}}}
                note={`Choose up to ${SOCIAL_MAX_DAYS} complete days. Both the selected dates and the matching previous period must fit within Meta’s 90-day history.`}
                disabled={insightStatus.busy}
                onApply={range=>{setStart(range.startIso);setEnd(range.endIso);setCustom(true);applyScope();setInsightStatus({busy:true});setPeriod({days:30,start:range.startIso,end:range.endIso});publishPerformancePeriod({days:"custom",start:range.startIso,end:range.endIso});setRevision(v=>v+1);}} />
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
            {(
              <div className="mt-4">
                <PerformanceUpdateControl
                  busy={insightStatus.busy}
                  dirty={
                    scopeDirty || (custom ? period.start!==start||period.end!==end : !!period.start||period.days!==draftDays)
                  }
                  valid={!!insightStatus.checkedAt && !insightStatus.error}
                  checkedAt={insightStatus.checkedAt}
                  onClick={() => {
                    applyScope();
                    setInsightStatus({ busy: true });
                    setPeriod(custom?{days:30,start,end}:{days:draftDays});
                    publishPerformancePeriod(custom?{days:"custom",start,end}:{days:draftDays});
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
              key={`${appliedScope.propertyId}:${appliedScope.platform}:${appliedPage?.sourceRevision ?? ""}:${JSON.stringify(period)}`}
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
                  {connection.name} · {connection.properties.length ? `${connection.properties.length} Pages` : "No Page access"}
                  {connection.expired ? " · Reconnect needed" : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                {!connection.properties.length && <a href="/api/social/meta/connect?business=1" target="_blank" rel="noopener noreferrer" onClick={beginConnection} className={socialButton}>Connect business Pages</a>}
                <button type="button" className={socialButton} disabled={!!refreshingPages || !!removing} onClick={() => void refreshPages(connection)}>{refreshingPages === connection.id ? "Checking Pages…" : "Refresh Pages"}</button>
                <Link href="https://www.facebook.com/settings?tab=business_tools" target="_blank" rel="noopener noreferrer" className={socialButton}>Edit Page access ↗</Link>
                <button
                  type="button"
                  className={socialButton}
                  disabled={!!removing}
                  onClick={() => void disconnect(connection)}
                >
                  {removing === connection.id ? "Disconnecting…" : "Disconnect"}
                </button>
                </div>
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
    displayedPeriod?: { startIso: string; endIso: string };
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
      displayedPeriod: state.data ? {
        startIso: state.data.range.current.start,
        endIso: state.data.range.current.end,
      } : undefined,
      busy: state.busy || contentStatus.busy,
      checkedAt:
        state.data?.fetchedAt && contentStatus.checkedAt
          ? [state.data.fetchedAt, contentStatus.checkedAt].sort()[0]
          : undefined,
      error: state.error || contentStatus.error || undefined,
    });
  }, [state.busy, state.data, state.error, revision, contentStatus]);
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
          {!state.busy && !state.error && <SaveReportEvidence input={{kind:"SOCIAL",propertyId,platform,mode:effectiveMode,start:state.data.range.current.start,end:state.data.range.current.end,checkedAt:state.data.fetchedAt}}/>}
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
