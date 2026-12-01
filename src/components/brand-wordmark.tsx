import artwork from "@/lib/brand-artwork.json";

/** Approved report-sheet identity: shared vector icon with a single-color wordmark. */
export function BrandWordmark({ className = "h-7 w-auto", inverse = false }: {
  className?: string;
  inverse?: boolean;
}) {
  const ink = inverse ? "#ffffff" : "currentColor";
  const icon = artwork.reportIcon;
  const { iconSize, textOffset } = artwork.lockup;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${artwork.width + textOffset} ${artwork.height}`}
      width={artwork.width + textOffset} height={artwork.height} role="img" aria-label="NextReport" focusable="false"
      className={`nre-brand-wordmark ${className}`}>
      <svg x="0" y={(artwork.height - iconSize) / 2} width={iconSize} height={iconSize} viewBox="0 0 64 64" aria-hidden="true">
        <path d={icon.pagePath} fill="#fff" stroke={icon.color} strokeWidth="5" strokeLinejoin="round" />
        <path d={icon.foldPath} fill={icon.color} stroke={icon.color} strokeWidth="2" strokeLinejoin="round" />
        <path d={icon.linesPath} stroke={icon.color} strokeWidth="5" strokeLinecap="round" />
      </svg>
      <g transform={`translate(${textOffset} 0)`} fill={ink}>
        <path d={artwork.inkPath} />
        <path d={artwork.accentPath} />
      </g>
    </svg>
  );
}
