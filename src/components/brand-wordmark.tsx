import { useId } from "react";
import artwork from "@/lib/brand-artwork.json";

/** Approved cut-paper identity: shared vector icon with a single-color wordmark. */
export function BrandWordmark({ className = "h-7 w-auto", inverse = false }: {
  className?: string;
  inverse?: boolean;
}) {
  const id = useId();
  const gradient = `${id}-paper`, facet = `${id}-facet`;
  const ink = inverse ? "#ffffff" : "currentColor";
  const icon = artwork.reportIcon;
  const { iconSize, textOffset } = artwork.lockup;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${artwork.width + textOffset} ${artwork.height}`}
      width={artwork.width + textOffset} height={artwork.height} role="img" aria-label="NextReport" focusable="false"
      className={`nre-brand-wordmark ${className}`}>
      <svg x="0" y={(artwork.height - iconSize) / 2} width={iconSize} height={iconSize} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
            {icon.gradientStops.map(stop => <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />)}
          </linearGradient>
          <linearGradient id={facet} x1="0" y1="0" x2="1" y2="1">
            {icon.facetStops.map(stop => <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />)}
          </linearGradient>
        </defs>
        <path d={icon.pagePath} fill={`url(#${gradient})`} />
        <path d={icon.facetPath} fill={`url(#${facet})`} />
        <path d={icon.cutoutsPath} fill="#fff" />
      </svg>
      <g transform={`translate(${textOffset} 0)`} fill={ink}>
        <path d={artwork.inkPath} />
        <path d={artwork.accentPath} />
      </g>
    </svg>
  );
}
