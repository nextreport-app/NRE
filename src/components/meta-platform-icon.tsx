export function MetaPlatformIcon({ platform }: { platform: string }) {
  return (
    <span
      aria-hidden="true"
      style={{
        backgroundColor:
          platform === "facebook"
            ? "#1877f2"
            : platform === "instagram"
              ? "#c13584"
              : platform === "threads"
                ? "#101114"
                : "#e7f1ff",
      }}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${platform === "facebook" ? "bg-blue-600 text-white" : platform === "instagram" ? "bg-fuchsia-600 text-white" : platform === "threads" ? "bg-slate-900 text-white" : "bg-sky-100 text-blue-700"}`}
    >
      <svg
        style={{
          color: platform === "audience_network" ? "#1769d2" : "#ffffff",
        }}
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        {platform === "facebook" ? (
          <path
            fill="currentColor"
            stroke="none"
            d="M14 22v-9h3l.5-4H14V6.5c0-1 .3-1.5 1.5-1.5H18V1.5c-.6-.1-1.8-.3-3-.3-3 0-5 1.8-5 5.1V9H7v4h3v9z"
          />
        ) : platform === "instagram" ? (
          <>
            <rect x="3" y="3" width="18" height="18" rx="5" />
            <circle cx="12" cy="12" r="4" />
            <circle
              cx="17.5"
              cy="6.5"
              r="1"
              fill="currentColor"
              stroke="none"
            />
          </>
        ) : platform === "threads" ? (
          <path
            strokeLinecap="round"
            d="M19.5 8C18.5 3 14.7 2 12 2 6 2 3.5 6 3.5 12S6 22 12 22c6 0 9-4 8-8-1-4-11-5-11-1 0 4 7 4 7-2 0-5-5-6-7-3"
          />
        ) : (
          <>
            <path d="m6 7 12 1M7 8l4 10M18 9l-6 9" />
            <circle cx="5" cy="6" r="3" />
            <circle cx="19" cy="7" r="3" />
            <circle cx="12" cy="20" r="3" />
          </>
        )}
      </svg>
    </span>
  );
}
