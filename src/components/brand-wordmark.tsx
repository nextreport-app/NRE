import artwork from "@/lib/brand-artwork.json";

/** Approved vector geometry; lettering adapts to the surface, donut colors stay fixed. */
export function BrandWordmark({ className = "h-7 w-auto", inverse = false }: {
  className?: string;
  inverse?: boolean;
}) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={artwork.viewBox}
      width={artwork.width} height={artwork.height} role="img" aria-label="NextReport" focusable="false"
      className={`nre-brand-wordmark ${inverse ? "nre-brand-wordmark-inverse" : ""} ${className}`}
      dangerouslySetInnerHTML={{ __html: artwork.svg }} />
  );
}
