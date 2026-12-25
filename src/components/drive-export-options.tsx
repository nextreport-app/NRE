"use client";
import { useState } from "react";

export function useDriveOptions(reportId?: string | null) {
  const [choice, setChoice] = useState<{ id: string; folder: boolean; share: boolean }>();
  const [saved, setSaved] = useState<{ id: string; shared: boolean }>();
  const current = reportId && choice?.id === reportId ? choice : undefined;
  const folder = current?.folder ?? false;
  const share = current?.share ?? false;
  return {
    folder, share,
    savedShared: saved?.id === reportId ? saved?.shared : undefined,
    recordSave: (shared: boolean) => setSaved({ id: reportId ?? "", shared }),
    reset: () => setChoice(undefined),
    selectFolder: (value: boolean) => setChoice({ id: reportId ?? "", folder: value, share: false }),
    selectShare: (value: boolean) => setChoice({ id: reportId ?? "", folder, share: value }),
  };
}

export function DriveExportOptions({ options, disabled }: {
  options: ReturnType<typeof useDriveOptions>;
  disabled: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="my-3 min-w-0 rounded-xl border border-dash-border p-3 text-sm">
      <legend className="px-1 font-semibold">Google Slides access</legend>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={options.folder}
          onChange={e => options.selectFolder(e.target.checked)} />
        Save in a specific folder
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={options.share}
          onChange={e => options.selectShare(e.target.checked)} />
        Allow anyone with the link to view this copy
      </label>
      <p role="status" className="mt-1 text-xs leading-relaxed text-dash-ink-secondary">
        {options.folder ? "People with folder access may inherit access to this copy. " : "Destination is My Drive. "}
        {options.share ? "Anyone with the link can view the slides without signing in. The link can be included in report emails." :
          options.folder ? "Link sharing is off." : "Private to the connected account. Link sharing is off."}
      </p>
    </fieldset>
  );
}
