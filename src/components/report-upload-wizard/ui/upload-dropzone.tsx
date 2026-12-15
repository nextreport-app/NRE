"use client";

import { useState } from "react";
import { ACCEPTED_FILE_TYPES } from "../constants";

export function UploadDropzone({ file, onFileSelected, disabled = false }: { file: File | null; onFileSelected: (f: File | null) => void; disabled?: boolean }) {
  const [dragOver, setDragOver] = useState(false);
  return (
    <label
      aria-disabled={disabled}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (disabled) return;
        const dropped = e.dataTransfer.files?.[0];
        if (dropped) onFileSelected(dropped);
      }}
      className={`flex ${disabled ? "cursor-wait opacity-60" : "cursor-pointer"} flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-6 text-center transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-dash-accent ${
        dragOver ? "border-dash-accent bg-dash-accent/10" : "border-dash-border bg-dash-bg hover:bg-dash-border/20"
      }`}
    >
      <input
        type="file"
        aria-label="Choose report data file"
        disabled={disabled}
        accept={ACCEPTED_FILE_TYPES}
        onChange={(e) => { if (!disabled) onFileSelected(e.target.files?.[0] ?? null); }}
        className="sr-only"
      />
      <span aria-hidden="true" className="mb-2 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-dash-accent/30 bg-dash-accent/10 text-dash-accent">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6M12 18v-7m-3 3 3-3 3 3" />
        </svg>
      </span>
      <span className="max-w-full break-all text-[14px] font-medium text-dash-ink">
        {file ? file.name : <><span className="sm:hidden">Tap to choose your CSV or spreadsheet</span><span className="hidden sm:inline">Drop your CSV here or click to browse</span></>}
      </span>
      {!file && <span className="text-[14px] text-dash-ink-secondary">CSV, Excel, TSV, TXT</span>}
    </label>
  );
}
