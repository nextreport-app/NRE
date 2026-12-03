/** Shared dashboard refresh glyph; decorative so button labels stay accessible. */
export function RefreshIcon({ spinning = false }: { spinning?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={`inline-block shrink-0 align-middle ${spinning ? "motion-safe:animate-spin" : ""}`}
    >
      <path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7" />
    </svg>
  );
}
