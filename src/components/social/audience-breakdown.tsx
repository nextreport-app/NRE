"use client";
import { useState } from "react";
import { useSocialData, number, socialInput } from "./shared";
export function SocialAudienceBreakdown({
  propertyId,
}: {
  propertyId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="mt-4 border-t border-dash-border pt-3"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-semibold">
        Instagram audience breakdown
      </summary>
      {open && <Breakdown propertyId={propertyId} />}
    </details>
  );
}
function Breakdown({ propertyId }: { propertyId: string }) {
  const [breakdown, setBreakdown] = useState("country"),
    [revision, setRevision] = useState(0),
    state = useSocialData<{
      available: boolean;
      rows: { label: string; value: number }[];
      reason?: string;
    }>(
      `/api/social/properties/${encodeURIComponent(propertyId)}/audience`,
      { platform: "instagram", breakdown },
      revision,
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
            onClick={() => setRevision((value) => value + 1)}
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
        <ul className="mt-3 space-y-2">
          {state.data.rows.map((row) => (
            <li
              key={row.label}
              className="flex items-center justify-between gap-3 rounded-lg border border-dash-border p-3 text-sm"
            >
              <span>{row.label}</span>
              <strong>{number(row.value)}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
