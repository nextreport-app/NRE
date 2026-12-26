import { brandAsset } from "./brand-assets";

/** PNG wordmarks preserve the approved lettering in email clients without SVG support. */
export function emailBrandWordmark(base = "https://nextreport.net", inverse = false): string {
  const source = new URL(brandAsset(`/brand/nextreport-wordmark${inverse ? "-inverse" : ""}.png`), base)
    .toString().replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return `<img src="${source}" alt="NextReport" width="180" height="33" style="display:inline-block;vertical-align:middle;border:0;outline:none;width:180px;max-width:100%;height:auto" />`;
}
