import type { Metadata } from "next";
import { brandAsset } from "./brand-assets";
import type { ReportBrandingSettings } from "./report-branding";

const reportIcon = "/report-icons/document.svg";
const neutralImage = "/report-icons/document.png";

/** Use the report's saved branding, including for unfurlers that never render the page. */
export function reportShareMetadata(
  title: string,
  description: string,
  branding: ReportBrandingSettings,
): Metadata {
  const branded = branding.mode === "nextreport";
  const image = branded ? brandAsset("/logo.png") : neutralImage;
  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false },
    ...(!branded && {
      applicationName: null,
      authors: null,
      creator: null,
      publisher: null,
      icons: {
        icon: { url: reportIcon, type: "image/svg+xml", sizes: "any" },
        shortcut: neutralImage,
        apple: neutralImage,
      },
    }),
    openGraph: { title, description, images: [{ url: image }] },
    twitter: { card: "summary", title, description, images: [image] },
  };
}
