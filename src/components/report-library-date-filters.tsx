"use client";
import { useState } from "react";
import { WizardDatePicker } from "./report-upload-wizard/ui/wizard-date-picker";
/** Styled calendars retain native GET filtering through hidden ISO date fields. */
export function ReportLibraryDateFilters({
  initialFrom = "",
  initialTo = "",
}: {
  initialFrom?: string;
  initialTo?: string;
}) {
  const [from, setFrom] = useState(initialFrom),
    [to, setTo] = useState(initialTo);
  return (
    <div className="nre-library-date-filters">
      <input type="hidden" name="from" value={from} />
      <input type="hidden" name="to" value={to} />
      <WizardDatePicker
        label="Generated from"
        placeholder="Any start date"
        value={from}
        onChange={setFrom}
        maxIso={to || undefined}
        showYear
      />
      <WizardDatePicker
        label="Generated to"
        placeholder="Any end date"
        value={to}
        onChange={setTo}
        minIso={from || undefined}
        showYear
      />
      {(from || to) && (
        <button
          type="button"
          className="nre-library-clear-dates"
          onClick={() => {
            setFrom("");
            setTo("");
          }}
        >
          Clear dates
        </button>
      )}
    </div>
  );
}
