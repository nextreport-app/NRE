"use client";
import { useState } from "react";
import { useSocialData, number, socialInput } from "./shared";
export function SocialAudienceBreakdown({
  propertyId,
  revision = 0,
}: {
  propertyId: string;
  revision?: number;
}) {
  return (
    <div className="mt-4 border-t border-dash-border pt-4">
      <h3 className="text-base font-semibold">Instagram audience breakdown</h3>
      <Breakdown propertyId={propertyId} revision={revision} />
    </div>
  );
}
function Breakdown({
  propertyId,
  revision,
}: {
  propertyId: string;
  revision: number;
}) {
  const [breakdown, setBreakdown] = useState("country"),
    [attempt, setAttempt] = useState(0),
    state = useSocialData<{
      available: boolean;
      rows: { label: string; value: number }[];
      reason?: string;
    }>(
      `/api/social/properties/${encodeURIComponent(propertyId)}/audience`,
      { platform: "instagram", breakdown },
      revision + attempt,
    );
  return (
    <div className="mt-3">
      <p className="text-xs text-dash-ink-secondary">
        Meta’s current follower demographic snapshot for its last-30-days
        window. This is separate from the selected date comparison.
      </p>
      <label className="mt-3 block text-sm">
        Audience dimension
        <select
          className={socialInput}
          value={breakdown}
          onChange={(event) => setBreakdown(event.target.value)}
        >
          <option value="country">Country</option>
          <option value="age">Age</option>
          <option value="gender">Gender</option>
        </select>
      </label>
      {state.busy && (
        <p role="status" className="mt-3 text-sm">
          Loading available audience insights…
        </p>
      )}
      {state.error && (
        <p role="alert" className="mt-3 text-sm text-red-500">
          {state.error}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Retry
          </button>
        </p>
      )}
      {state.data && !state.data.available && (
        <p className="mt-3 text-sm text-dash-ink-secondary">
          {state.data.reason ??
            "Meta has not made this breakdown available for this account."}
        </p>
      )}
      {state.data?.available && (
        <p className="mt-3 text-xs text-dash-ink-secondary">
          Top groups returned by Meta · follower counts
        </p>
      )}
      {state.data?.available && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {state.data.rows.map((row) => (
            <li
              key={row.label}
              className="flex items-center justify-between gap-3 rounded-lg border border-dash-border p-3 text-sm"
            >
              <span className="min-w-0 max-w-[50%] break-words">
                {breakdown === "country" && /^[A-Z]{2}$/.test(row.label)
                  ? (new Intl.DisplayNames(["en"], { type: "region" }).of(
                      row.label,
                    ) ?? row.label)
                  : breakdown === "gender"
                    ? ((
                        { F: "Female", M: "Male", U: "Unspecified" } as Record<
                          string,
                          string
                        >
                      )[row.label] ?? row.label)
                    : row.label}
              </span>
              <div className="min-w-0 flex-1">
                <div
                  className="h-1.5 rounded-full bg-dash-bg"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-blue-500"
                    style={{
                      width: `${(Math.max(0, row.value) / Math.max(1, ...state.data!.rows.map((item) => item.value))) * 100}%`,
                    }}
                  />
                </div>
              </div>
              <strong className="shrink-0 tabular-nums">
                {number(row.value)}
              </strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
