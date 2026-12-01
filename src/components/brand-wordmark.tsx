import artwork from "@/lib/brand-artwork.json";

/** Option B: wordmark only; the standalone N belongs to the favicon. */
export function BrandWordmark({ className = "h-7 w-auto", inverse = false }: {
  className?: string;
  inverse?: boolean;
}) {
  const ink = inverse ? "#ffffff" : "currentColor";
  const tail = artwork.accentTail;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${artwork.width} ${artwork.height}`}
      width={artwork.width} height={artwork.height} role="img" aria-label="NextReport" focusable="false"
      className={`nre-brand-wordmark ${className}`}>
      <path fill={ink} d={artwork.inkPath} />
      <path fill="#1769d2" d={artwork.accentPath} />
      <svg x={tail.x} y={tail.y} width={tail.width} height={tail.height}
        viewBox={`${tail.x} ${tail.y} ${tail.width} ${tail.height}`} overflow="hidden" aria-hidden="true">
        <path fill={ink} d={artwork.accentPath} />
      </svg>
    </svg>
  );
}
